import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export type UploadScope = 'workshop' | 'garage' | 'suborder';

export interface VerifiedImageInfo {
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  extension: 'jpg' | 'png' | 'webp';
}

interface S3Config {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBaseUrl: string | null;
}

const LOCAL_UPLOAD_ROOT = path.resolve(process.cwd(), '.autored-uploads');

export function detectVerifiedImageType(buffer: Buffer): VerifiedImageInfo | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { contentType: 'image/jpeg', extension: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { contentType: 'image/png', extension: 'png' };
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { contentType: 'image/webp', extension: 'webp' };
  }

  return null;
}

function getS3Config(): S3Config | null {
  const endpoint = process.env.S3_ENDPOINT?.trim();
  const bucket = process.env.S3_BUCKET?.trim();
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim();

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    return null;
  }

  return {
    endpoint: endpoint.replace(/\/+$/, ''),
    region: process.env.S3_REGION?.trim() || 'auto',
    bucket,
    accessKeyId,
    secretAccessKey,
    publicBaseUrl: process.env.S3_PUBLIC_BASE_URL?.trim().replace(/\/+$/, '') || null,
  };
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function encodeObjectPath(objectKey: string): string {
  return objectKey
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

async function signedS3Request(params: {
  config: S3Config;
  method: 'PUT' | 'GET';
  objectKey: string;
  body?: Buffer;
  contentType?: string;
}): Promise<Response> {
  const { config, method, objectKey, body, contentType } = params;
  const endpointUrl = new URL(config.endpoint);
  const canonicalUri = `/${encodeURIComponent(config.bucket)}/${encodeObjectPath(objectKey)}`;
  const targetUrl = `${endpointUrl.origin}${canonicalUri}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(body ?? '');

  const signedHeaderMap: Record<string, string> = {
    host: endpointUrl.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (contentType) {
    signedHeaderMap['content-type'] = contentType;
  }

  const sortedHeaderKeys = Object.keys(signedHeaderMap).sort();
  const canonicalHeaders = sortedHeaderKeys
    .map((key) => `${key}:${signedHeaderMap[key]}\n`)
    .join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const canonicalRequest = [
    method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, config.region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return fetch(targetUrl, {
    method,
    headers: {
      ...signedHeaderMap,
      Authorization: authorization,
    },
    body: body ? new Uint8Array(body) : undefined,
  });
}

function resolveConfinedLocalPath(objectKey: string): string {
  const normalized = path.resolve(LOCAL_UPLOAD_ROOT, objectKey);
  if (!normalized.startsWith(LOCAL_UPLOAD_ROOT + path.sep)) {
    throw new Error('Ruta de archivo fuera del directorio permitido.');
  }
  return normalized;
}

export async function uploadImageObject(params: {
  scope: UploadScope;
  tenantId: string;
  buffer: Buffer;
  imageInfo: VerifiedImageInfo;
}): Promise<{ url: string; key: string; storage: 's3' | 'local' }> {
  const filename = `${crypto.randomUUID()}.${params.imageInfo.extension}`;
  const objectKey = `${params.scope}/${params.tenantId}/${filename}`;
  const s3Config = getS3Config();

  if (s3Config) {
    const response = await signedS3Request({
      config: s3Config,
      method: 'PUT',
      objectKey,
      body: params.buffer,
      contentType: params.imageInfo.contentType,
    });

    if (!response.ok) {
      throw new Error(`Error al subir archivo a almacenamiento S3/R2 (${response.status}).`);
    }

    // Documentos privados de Garage siempre pasan por /api/uploads para validar sesión del dueño
    const url =
      params.scope !== 'garage' && s3Config.publicBaseUrl
        ? `${s3Config.publicBaseUrl}/${objectKey}`
        : `/api/uploads/${objectKey}`;

    return { url, key: objectKey, storage: 's3' };
  }

  const targetPath = resolveConfinedLocalPath(objectKey);
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, params.buffer);

  return {
    url: `/api/uploads/${objectKey}`,
    key: objectKey,
    storage: 'local',
  };
}

export async function readImageObject(
  objectKey: string
): Promise<{ buffer: Buffer; contentType: string } | null> {
  const ext = path.extname(objectKey).toLowerCase();
  const contentType =
    ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';

  const s3Config = getS3Config();
  if (s3Config) {
    const response = await signedS3Request({
      config: s3Config,
      method: 'GET',
      objectKey,
    });
    if (response.status === 404) return null;
    if (!response.ok) {
      throw new Error(`Error al leer archivo desde S3/R2 (${response.status}).`);
    }
    const arrayBuffer = await response.arrayBuffer();
    return { buffer: Buffer.from(arrayBuffer), contentType };
  }

  try {
    const targetPath = resolveConfinedLocalPath(objectKey);
    const buffer = await fs.readFile(targetPath);
    return { buffer, contentType };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT') return null;
    throw err;
  }
}