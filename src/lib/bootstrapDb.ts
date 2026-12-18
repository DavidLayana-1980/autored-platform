import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import {
  ownerAccounts,
  ownerAlerts,
  ownerDocumentVault,
  ownerPrivateExpenses,
  ownerVehicles,
} from '@/db/garage-schema';
import {
  assets,
  commercialLineItems,
  customers,
  internalOrderLedger,
  inventoryItems,
  organizations,
  subWorkOrders,
  technicalRecords,
  workOrders,
} from '@/db/schema';

export const PILOT_ORG_RUC = '1792847561001';
export const PILOT_OWNER_EMAIL = 'carlos.mendoza@ejemplo.ec';

export interface PilotContextIds {
  organizationId: string;
  organizationName: string;
  ownerId: string;
}

/**
 * Inicialización idempotente para piloto local/staging:
 * Si la base de datos está vacía, crea 1 taller piloto, 1 propietario Garage
 * con 3 vehículos compartidos por placa, stock inicial y 1 orden activa conectada.
 * Si ya existen, simplemente retorna sus UUID reales.
 */
export async function ensurePilotSeedData(): Promise<PilotContextIds> {
  // 1. Organización piloto (AutoRed Talleres)
  let [org] = await db
    .select()
    .from(organizations)
    .where(eq(organizations.ruc, PILOT_ORG_RUC))
    .limit(1);

  if (!org) {
    [org] = await db
      .insert(organizations)
      .values({
        tradeName: 'TecniMotor Pichincha',
        legalName: 'Servicios Automotrices Pichincha S.A.S.',
        ruc: PILOT_ORG_RUC,
        taxRegime: 'RIMPE_EMPRENDEDOR',
        sriEstablishmentCode: '001',
        sriEmissionPointCode: '001',
        city: 'Quito',
        sector: 'Av. 6 de Diciembre y Eloy Alfaro',
        whatsappPhone: '0995443322',
        defaultWorkflow: 'DIAGNOSTIC',
        defaultUsageUnit: 'KM',
        specialties: ['Diagnóstico OBD2', 'Frenos', 'Inyección', 'Enderezada y Pintura'],
        capabilities: {
          subOrders: true,
          benchParts: true,
          stagePipeline: true,
          inventory: true,
          fleets: true,
          partsRfq: true,
          insurance: true,
          sriBilling: true,
          privateLibrary: true,
        },
        isPublicListed: true,
        isVerified: true,
        acceptsSubOrders: true,
        avgResponseMinutes: 20,
      })
      .returning();
  }

  // 2. Propietario piloto (AutoRed Garage B2C)
  let [owner] = await db
    .select()
    .from(ownerAccounts)
    .where(eq(ownerAccounts.email, PILOT_OWNER_EMAIL))
    .limit(1);

  if (!owner) {
    [owner] = await db
      .insert(ownerAccounts)
      .values({
        fullName: 'Carlos Mendoza',
        email: PILOT_OWNER_EMAIL,
        whatsappPhone: '0998123456',
        idNumber: '1718456290',
        city: 'Quito',
      })
      .returning();
  }

  // 3. Activos compartidos por placa (intersección neutra B2B <-> B2C)
  const ensureAsset = async (data: {
    plateNormalized: string;
    plateDisplay: string;
    assetType: 'VEHICLE_LIGHT' | 'MOTORCYCLE';
    vin?: string;
    brand: string;
    model: string;
    year: number;
    fuelType: string;
    color: string;
    nickname: string;
    rtvMonth: number;
  }) => {
    let [asset] = await db
      .select()
      .from(assets)
      .where(eq(assets.plateNormalized, data.plateNormalized))
      .limit(1);

    if (!asset) {
      [asset] = await db
        .insert(assets)
        .values({
          assetType: data.assetType,
          plateNormalized: data.plateNormalized,
          plateDisplay: data.plateDisplay,
          vin: data.vin ?? null,
          brand: data.brand,
          model: data.model,
          year: data.year,
          fuelType: data.fuelType,
          color: data.color,
        })
        .returning();
    }

    const [linked] = await db
      .select()
      .from(ownerVehicles)
      .where(
        and(eq(ownerVehicles.ownerAccountId, owner.id), eq(ownerVehicles.assetId, asset.id))
      )
      .limit(1);

    if (!linked) {
      await db.insert(ownerVehicles).values({
        ownerAccountId: owner.id,
        assetId: asset.id,
        nickname: data.nickname,
        rtvCalendarMonth: data.rtvMonth,
        isActive: true,
        allowWorkshopHistorySync: true,
      });
    }

    return asset;
  };

  const tucson = await ensureAsset({
    plateNormalized: 'PBQ4821',
    plateDisplay: 'PBQ-4821',
    assetType: 'VEHICLE_LIGHT',
    vin: 'KMHJ3813BMU219044',
    brand: 'Hyundai',
    model: 'Tucson NX4 2.0',
    year: 2021,
    fuelType: 'Gasolina',
    color: 'Gris Grafito',
    nickname: 'SUV Familiar',
    rtvMonth: 2,
  });

  const dmax = await ensureAsset({
    plateNormalized: 'GTR9154',
    plateDisplay: 'GTR-9154',
    assetType: 'VEHICLE_LIGHT',
    vin: '8LBETF3G5L0182931',
    brand: 'Chevrolet',
    model: 'D-Max Hi-Ride 3.0 CRDI',
    year: 2020,
    fuelType: 'Diésel',
    color: 'Blanco',
    nickname: 'Camioneta de obra',
    rtvMonth: 5,
  });

  await ensureAsset({
    plateNormalized: 'IX482N',
    plateDisplay: 'IX-482N',
    assetType: 'MOTORCYCLE',
    brand: 'Honda',
    model: 'CB190R',
    year: 2023,
    fuelType: 'Gasolina',
    color: 'Rojo / Negro',
    nickname: 'Moto ciudad',
    rtvMonth: 3,
  });

  // 4. Stock mínimo inicial para el taller piloto
  const existingStock = await db
    .select({ id: inventoryItems.id })
    .from(inventoryItems)
    .where(eq(inventoryItems.organizationId, org.id))
    .limit(1);

  if (existingStock.length === 0) {
    await db.insert(inventoryItems).values([
      {
        organizationId: org.id,
        sku: 'FRN-DMAX-CER',
        name: 'Juego pastillas delanteras cerámicas D-Max',
        category: 'Frenos',
        brand: 'Bosch',
        compatibleModels: 'Chevrolet D-Max 2.5 / 3.0 CRDI (2015–2024)',
        unit: 'JGO',
        stockOnHand: '4.00',
        minStockAlert: '3.00',
        averageCost: '34.00',
        salePrice: '64.00',
        defaultWarrantyMonths: 6,
      },
      {
        organizationId: org.id,
        sku: 'ACE-5W30-5L',
        name: 'Aceite sintético 5W-30 (galón 5L)',
        category: 'Lubricantes',
        brand: 'Mobil 1',
        compatibleModels: 'Gasolina livianos y SUVs',
        unit: 'GAL',
        stockOnHand: '12.00',
        minStockAlert: '5.00',
        averageCost: '32.00',
        salePrice: '54.00',
        defaultWarrantyMonths: 3,
      },
    ]);
  }

  // 5. Orden de trabajo inicial conectada en vivo con Garage (placa GTR-9154)
  const existingOrders = await db
    .select({ id: workOrders.id })
    .from(workOrders)
    .where(eq(workOrders.organizationId, org.id))
    .limit(1);

  if (existingOrders.length === 0) {
    const [customer] = await db
      .insert(customers)
      .values({
        organizationId: org.id,
        fullName: owner.fullName,
        idNumber: owner.idNumber,
        whatsappPhone: owner.whatsappPhone,
        email: owner.email,
      })
      .returning();

    const [order] = await db
      .insert(workOrders)
      .values({
        organizationId: org.id,
        orderNumber: 'OT-2026-0418',
        assetId: dmax.id,
        customerId: customer.id,
        workflowMode: 'DIAGNOSTIC',
        status: 'AWAITING_APPROVAL',
        usageReading: 118400,
        usageUnit: 'KM',
        fuelLevelPct: 60,
        assignedTechnician: 'Marco Villacís',
        nextServiceKm: 123400,
      })
      .returning();

    await db.insert(technicalRecords).values({
      workOrderId: order.id,
      assetId: dmax.id,
      organizationId: org.id,
      customerComplaint: 'Revisión pre-RTV AMT y vibración leve al frenar en bajada.',
      technicalDiagnosis:
        'Pastillas delanteras al 15% con discos cristalizados; bujes de barra estabilizadora con juego leve. Emisiones diésel dentro de norma.',
      dtcCodes: ['P0299'],
      receptionPhotos: [],
      shareInPassport: true,
    });

    await db.insert(commercialLineItems).values([
      {
        workOrderId: order.id,
        organizationId: org.id,
        lineType: 'PART',
        description: 'Juego pastillas delanteras cerámicas D-Max',
        partOrigin: 'WORKSHOP_STOCK',
        warrantyMonths: 6,
        quantity: '1.00',
        unitPrice: '64.00',
        approvalState: 'APPROVED',
        approvedAt: new Date(),
      },
      {
        workOrderId: order.id,
        organizationId: org.id,
        lineType: 'LABOR',
        description: 'Rectificación de discos delanteros + montaje y purga',
        warrantyMonths: 3,
        quantity: '1.00',
        unitPrice: '48.00',
        approvalState: 'PENDING',
      },
      {
        workOrderId: order.id,
        organizationId: org.id,
        lineType: 'PART',
        description: 'Juego bujes barra estabilizadora delantera (pre-RTV)',
        partOrigin: 'THIRD_PARTY_BOUGHT',
        warrantyMonths: 6,
        quantity: '1.00',
        unitPrice: '36.00',
        approvalState: 'PENDING',
      },
    ]);

    await db.insert(internalOrderLedger).values({
      workOrderId: order.id,
      organizationId: org.id,
      partsActualCost: '52.00',
      privateNotes: 'Cliente puntual, prefiere confirmar por WhatsApp antes de mediodía.',
      supplierNotes: 'Bujes cotizados en Repuestos Japón Av. 10 de Agosto.',
    });

    await db.insert(subWorkOrders).values({
      workOrderId: order.id,
      originOrgId: org.id,
      partnerName: 'Rectificadora del Norte',
      partnerWhatsapp: '0987654321',
      hideCustomerIdentity: true,
      componentDescription: 'Par de discos de freno delanteros D-Max 3.0',
      technicalBrief: 'Rectificado de precisión en torno, verificar espesor mínimo de seguridad.',
      partnerCost: '22.00',
      status: 'SENT',
    });
  }

  // 6. Gasto privado + alerta + documento inicial en Garage (invisibles para el taller)
  const existingExpenses = await db
    .select({ id: ownerPrivateExpenses.id })
    .from(ownerPrivateExpenses)
    .where(eq(ownerPrivateExpenses.ownerAccountId, owner.id))
    .limit(1);

  if (existingExpenses.length === 0) {
    await db.insert(ownerPrivateExpenses).values([
      {
        ownerAccountId: owner.id,
        assetId: tucson.id,
        category: 'FUEL',
        amount: '42.50',
        odometerReading: 64100,
        expenseDate: '2026-04-28',
        notes: 'Tanque lleno Súper — Primax Av. Shyris',
      },
      {
        ownerAccountId: owner.id,
        assetId: dmax.id,
        category: 'MATRICULACION_RTV',
        amount: '168.50',
        expenseDate: '2026-04-22',
        notes: 'Pago matrícula SRI + tasa AMT + SPPAT 2026',
      },
    ]);

    await db.insert(ownerAlerts).values([
      {
        ownerAccountId: owner.id,
        assetId: dmax.id,
        alertType: 'RTV',
        title: 'Matriculación y RTV 2026 (dígito 4 — Mayo)',
        dueDate: '2026-05-31',
        isResolved: false,
      },
      {
        ownerAccountId: owner.id,
        assetId: tucson.id,
        alertType: 'MAINTENANCE',
        title: 'Mantenimiento preventivo 65.000 km',
        dueKm: 65000,
        dueDate: '2026-06-15',
        isResolved: false,
      },
    ]);

    await db.insert(ownerDocumentVault).values({
      ownerAccountId: owner.id,
      assetId: tucson.id,
      docType: 'MATRICULA',
      title: 'Matrícula vigente PBQ-4821',
      fileUrl: '',
      expiresOn: '2027-02-28',
    });
  }

  return {
    organizationId: org.id,
    organizationName: org.tradeName,
    ownerId: owner.id,
  };
}