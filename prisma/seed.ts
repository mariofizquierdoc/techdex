import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const db = new PrismaClient();

const day = (iso: string) => new Date(`${iso}T12:00:00`);

async function main() {
  const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? "admin@example.com").toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? "admin1234";
  const viewerEmail = (process.env.SEED_VIEWER_EMAIL ?? "viewer@example.com").toLowerCase();
  const viewerPassword = process.env.SEED_VIEWER_PASSWORD ?? "viewer1234";

  const admin = await db.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: { email: adminEmail, name: "Administrador", role: "ADMIN", passwordHash: await bcrypt.hash(adminPassword, 10) },
  });
  await db.user.upsert({
    where: { email: viewerEmail },
    update: {},
    create: { email: viewerEmail, name: "Lector", role: "VIEWER", passwordHash: await bcrypt.hash(viewerPassword, 10) },
  });

  // Company data printed on actas. The placeholder name (COMPANY_PLACEHOLDER in src/lib/validation.ts) blocks
  // generating actas until an admin fills in Configuración › Empresa.
  await db.companySettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1, legalName: "Nombre de la empresa" } });

  // Asset tag prefix → category name. Upserted by prefix, so a database seeded
  // with other names (e.g. the earlier English ones) keeps them.
  const categoryNames: [string, string][] = [
    ["LT", "Portátil"],
    ["DT", "Escritorio"],
    ["MN", "Monitor"],
    ["UP", "UPS / Regulador"],
    ["PR", "Impresora"],
    ["SC", "Escáner"],
    ["PH", "Teléfono"],
    ["TB", "Tableta"],
    ["NW", "Redes"],
    ["CC", "CCTV / Seguridad"],
    ["BI", "Biométrico"],
    ["PE", "Periférico"],
    ["OT", "Otro"],
  ];
  const categories: Record<string, string> = {};
  for (const [prefix, name] of categoryNames) {
    const c = await db.category.upsert({ where: { prefix }, update: {}, create: { name, prefix } });
    categories[prefix] = c.id;
  }

  const branches: Record<string, string> = {};
  for (const name of ["Guayaquil", "Quito", "Cuenca", "Manta", "Machala"]) {
    branches[name] = (await db.branch.upsert({ where: { name }, update: {}, create: { name } })).id;
  }

  const locationsByBranch: [string, string][] = [
    ["Guayaquil", "Matriz, piso 1"],
    ["Guayaquil", "Matriz, piso 2"],
    ["Guayaquil", "Remoto"],
    ["Guayaquil", "Bodega"],
    ["Quito", "Oficina"],
  ];
  const loc: Record<string, string> = {};
  for (const [branch, name] of locationsByBranch) {
    const branchId = branches[branch];
    const l = await db.location.upsert({
      where: { branchId_name: { branchId, name } },
      update: {},
      create: { name, branchId },
    });
    loc[name] = l.id;
  }

  const departments: Record<string, string> = {};
  for (const name of ["Sistemas", "Contabilidad", "Comercial", "Caja"]) {
    departments[name] = (await db.department.upsert({ where: { name }, update: {}, create: { name } })).id;
  }

  // Sample data only on an empty inventory, so re-running the seed is safe; never in production installs.
  if (process.env.SEED_SAMPLE_DATA === "false") {
    console.log("SEED_SAMPLE_DATA=false: se omitieron los datos de ejemplo.");
    return;
  }
  if ((await db.item.count()) > 0) {
    console.log("Ya existen equipos; se omitieron los datos de ejemplo.");
    return;
  }

  const [ana, ben, carla] = await Promise.all([
    db.person.create({
      data: { name: "Ana Torres", email: "ana.torres@example.com", jobTitle: "Diseñadora", departmentId: departments.Comercial, branchId: branches.Guayaquil },
    }),
    db.person.create({
      data: { name: "Ben Okafor", email: "ben.okafor@example.com", jobTitle: "Desarrollador backend", departmentId: departments.Sistemas, branchId: branches.Guayaquil },
    }),
    db.person.create({
      data: { name: "Carla Nguyen", email: "carla.nguyen@example.com", jobTitle: "Contadora", departmentId: departments.Contabilidad, branchId: branches.Quito },
    }),
  ]);
  const by = { createdById: admin.id };

  // Portátil: comprado, entregado a Ana, reparado y luego pasado a Ben.
  const laptop = await db.item.create({
    data: {
      assetTag: "LT-0001",
      serialNumber: "5CG1234XYZ",
      categoryId: categories.LT,
      brand: "Dell",
      model: "Latitude 5440",
      description: "Portátil empresarial 14\"",
      specs: { CPU: "Intel Core i7-1365U", RAM: "16 GB", Almacenamiento: "SSD 512 GB" },
      condition: "Buena, 8/10. Teclado nuevo.",
      status: "IN_USE",
      purchasePriceCents: 129900,
      purchasedAt: day("2025-02-10"),
      invoiceNumber: "INV-2025-0117",
      warrantyExpiresAt: day("2027-02-10"),
      locationId: loc["Matriz, piso 2"],
    },
  });
  const anaLaptop = await db.assignment.create({
    data: { itemId: laptop.id, personId: ana.id, jobTitle: "Diseñadora", locationId: loc["Matriz, piso 1"], startedAt: day("2025-02-12"), endedAt: day("2026-03-01") },
  });
  const benLaptop = await db.assignment.create({
    data: { itemId: laptop.id, personId: ben.id, jobTitle: "Desarrollador backend", locationId: loc["Matriz, piso 2"], startedAt: day("2026-03-01") },
  });
  await db.itemEvent.createMany({
    data: [
      { itemId: laptop.id, type: "PURCHASED", occurredAt: day("2025-02-10"), toStatus: "IN_STORAGE", ...by },
      { itemId: laptop.id, type: "ASSIGNED", occurredAt: day("2025-02-12"), personId: ana.id, assignmentId: anaLaptop.id, locationId: loc["Matriz, piso 1"], fromStatus: "IN_STORAGE", toStatus: "IN_USE", ...by },
      { itemId: laptop.id, type: "STATUS_CHANGED", occurredAt: day("2025-09-03"), personId: ana.id, assignmentId: anaLaptop.id, notes: "Fallan teclas del teclado", fromStatus: "IN_USE", toStatus: "IN_REPAIR", ...by },
      { itemId: laptop.id, type: "REPAIRED", occurredAt: day("2025-09-20"), personId: ana.id, assignmentId: anaLaptop.id, notes: "Teclado reemplazado", costCents: 8900, fromStatus: "IN_REPAIR", toStatus: "IN_USE", ...by },
      { itemId: laptop.id, type: "UNASSIGNED", occurredAt: day("2026-03-01"), personId: ana.id, assignmentId: anaLaptop.id, locationId: loc["Matriz, piso 1"], notes: "Reasignado a Ben Okafor", ...by },
      { itemId: laptop.id, type: "ASSIGNED", occurredAt: day("2026-03-01"), personId: ben.id, assignmentId: benLaptop.id, locationId: loc["Matriz, piso 2"], ...by },
    ],
  });

  const monitor = await db.item.create({
    data: {
      assetTag: "MN-0001",
      categoryId: categories.MN,
      brand: "LG",
      model: "27UL500",
      description: "Monitor 4K de 27\"",
      specs: { Tamaño: "27\"", Resolución: "3840×2160" },
      condition: "La pantalla tiene un píxel muerto en la esquina",
      status: "IN_USE",
      purchasePriceCents: 32000,
      purchasedAt: day("2024-11-05"),
      warrantyExpiresAt: day("2027-01-15"),
      locationId: loc.Remoto,
    },
  });
  const carlaMonitor = await db.assignment.create({
    data: { itemId: monitor.id, personId: carla.id, jobTitle: "Contadora", locationId: loc.Remoto, startedAt: day("2024-11-07") },
  });
  await db.itemEvent.createMany({
    data: [
      { itemId: monitor.id, type: "PURCHASED", occurredAt: day("2024-11-05"), toStatus: "IN_STORAGE", ...by },
      { itemId: monitor.id, type: "ASSIGNED", occurredAt: day("2024-11-07"), personId: carla.id, assignmentId: carlaMonitor.id, locationId: loc.Remoto, fromStatus: "IN_STORAGE", toStatus: "IN_USE", ...by },
      { itemId: monitor.id, type: "NOTE", occurredAt: day("2025-06-14"), personId: carla.id, assignmentId: carlaMonitor.id, notes: "La pantalla tiene un píxel muerto en la esquina", ...by },
    ],
  });

  await db.item.create({
    data: {
      assetTag: "PH-0001",
      serialNumber: "F2LXK9ABC",
      categoryId: categories.PH,
      brand: "Apple",
      model: "iPhone 14",
      description: "Teléfono de la empresa",
      specs: { Almacenamiento: "128 GB" },
      condition: "Pantalla no funciona",
      status: "IN_REPAIR",
      purchasePriceCents: 79900,
      purchasedAt: day("2025-05-20"),
      invoiceNumber: "PO-88213",
      warrantyExpiresAt: day("2026-05-20"),
      locationId: loc.Bodega,
      events: {
        create: [
          { type: "PURCHASED", occurredAt: day("2025-05-20"), locationId: loc.Bodega, toStatus: "IN_STORAGE", ...by },
          { type: "STATUS_CHANGED", occurredAt: day("2026-10-30"), notes: "Pantalla no funciona, enviado al proveedor", fromStatus: "IN_STORAGE", toStatus: "IN_REPAIR", ...by },
        ],
      },
    },
  });

  await db.item.create({
    data: {
      assetTag: "PE-0001",
      categoryId: categories.PE,
      brand: "Logitech",
      model: "MX Keys",
      description: "Teclado inalámbrico",
      condition: "Como nuevo",
      status: "IN_STORAGE",
      purchasePriceCents: 9999,
      purchasedAt: day("2026-08-01"),
      locationId: loc.Bodega,
      events: {
        create: [{ type: "PURCHASED", occurredAt: day("2026-08-01"), locationId: loc.Bodega, notes: "Como nuevo", toStatus: "IN_STORAGE", ...by }],
      },
    },
  });

  // Shared desktop held by a department, with its monitor attached.
  const desktop = await db.item.create({
    data: {
      assetTag: "DT-0001",
      categoryId: categories.DT,
      brand: "Lenovo",
      model: "ThinkCentre M920s",
      description: "PC de caja",
      specs: { CPU: "Intel Core i5-8500", RAM: "16 GB", Almacenamiento: "SSD 480 GB", AnyDesk: "123456789" },
      condition: "Buena",
      status: "IN_USE",
      locationId: loc["Matriz, piso 1"],
    },
  });
  const deskMonitor = await db.item.create({
    data: {
      assetTag: "MN-0002",
      categoryId: categories.MN,
      brand: "LG",
      model: "20MK400H",
      description: "Monitor de 20\"",
      status: "IN_USE",
      locationId: loc["Matriz, piso 1"],
      attachedToId: desktop.id,
    },
  });
  for (const item of [desktop, deskMonitor]) {
    const a = await db.assignment.create({
      data: { itemId: item.id, departmentId: departments.Caja, locationId: loc["Matriz, piso 1"], startedAt: day("2025-07-01") },
    });
    await db.itemEvent.createMany({
      data: [
        { itemId: item.id, type: "PURCHASED", occurredAt: day("2025-06-20"), toStatus: "IN_STORAGE", ...by },
        { itemId: item.id, type: "ASSIGNED", occurredAt: day("2025-07-01"), assignmentId: a.id, locationId: loc["Matriz, piso 1"], fromStatus: "IN_STORAGE", toStatus: "IN_USE", ...by },
      ],
    });
  }
  await db.itemEvent.createMany({
    data: [
      { itemId: deskMonitor.id, type: "ATTACHED", occurredAt: day("2025-07-01"), notes: "Vinculado a DT-0001", ...by },
      { itemId: desktop.id, type: "ATTACHED", occurredAt: day("2025-07-01"), notes: "MN-0002 vinculado", ...by },
    ],
  });

  // Services: a PBX contract with its lines, a mobile line, a domain due for renewal, a printer lease.
  const vendors: Record<string, string> = {};
  for (const name of ["Claro", "Movistar", "CNT", "NIC.ec", "Kyocera Leasing"]) {
    vendors[name] = (await db.vendor.upsert({ where: { name }, update: {}, create: { name } })).id;
  }
  const service = async (data: Parameters<typeof db.service.create>[0]["data"], startedAt: Date) => {
    const svc = await db.service.create({ data });
    await db.serviceEvent.create({
      data: {
        serviceId: svc.id,
        type: "CREATED",
        occurredAt: startedAt,
        personId: svc.personId,
        departmentId: svc.departmentId,
        costCents: svc.costCents,
        billingMonths: svc.billingMonths,
        renewsAt: svc.renewsAt,
        toStatus: svc.status,
        ...by,
      },
    });
    return svc;
  };
  const pbx = await service(
    { type: "PBX", name: "PBX Guayaquil", identifier: "Contrato 00000001", vendorId: vendors.CNT, branchId: branches.Guayaquil, costCents: 8091, billingMonths: 1 },
    day("2024-01-15"),
  );
  for (const [n, number] of [["Recepción", "042000001"], ["Contabilidad", "042000002"]] as const) {
    await service(
      { type: "LANDLINE", name: `Línea PBX ${n}`, identifier: number, parentId: pbx.id, vendorId: vendors.CNT, branchId: branches.Guayaquil, costCents: 1463, billingMonths: 1 },
      day("2024-01-15"),
    );
  }
  await service(
    { type: "MOBILE_LINE", name: "Base Contabilidad", identifier: "0990000001", vendorId: vendors.Claro, departmentId: departments.Contabilidad, branchId: branches.Guayaquil, costCents: 1150, billingMonths: 1 },
    day("2025-03-01"),
  );
  const soon = new Date();
  soon.setDate(soon.getDate() + 20);
  await service(
    { type: "DOMAIN", name: "Dominio de la empresa", identifier: "example.ec", vendorId: vendors["NIC.ec"], costCents: 3500, billingMonths: 12, renewsAt: soon, paymentMethod: "Tarjeta de crédito" },
    day("2023-06-01"),
  );
  const lease = await service(
    { type: "PRINTER_LEASE", name: "Contrato de impresoras 2024", vendorId: vendors["Kyocera Leasing"], branchId: branches.Guayaquil, costCents: 45000, billingMonths: 1 },
    day("2024-02-01"),
  );
  await db.item.create({
    data: {
      assetTag: "PR-0001",
      categoryId: categories.PR,
      brand: "Kyocera",
      model: "PA5500x",
      description: "Impresora láser de red (arrendada)",
      status: "IN_USE",
      ownership: "LEASED",
      contractId: lease.id,
      locationId: loc["Matriz, piso 2"],
      events: { create: [{ type: "PURCHASED", occurredAt: day("2024-02-01"), locationId: loc["Matriz, piso 2"], toStatus: "IN_STORAGE", ...by }] },
    },
  });

  // Keep auto-generated tags after the hand-written sample ones.
  for (const [prefix, used] of [["LT", 1], ["MN", 2], ["PH", 1], ["PE", 1], ["DT", 1], ["PR", 1]] as const) {
    await db.category.update({ where: { id: categories[prefix] }, data: { tagCounter: used } });
  }

  console.log(`Datos creados: usuarios (${adminEmail}, ${viewerEmail}), categorías, sucursales, ubicaciones, departamentos, 3 personas, 7 equipos y 6 servicios.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
