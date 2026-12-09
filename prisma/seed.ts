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
    create: { email: adminEmail, name: "Admin", role: "ADMIN", passwordHash: await bcrypt.hash(adminPassword, 10) },
  });
  await db.user.upsert({
    where: { email: viewerEmail },
    update: {},
    create: { email: viewerEmail, name: "Viewer", role: "VIEWER", passwordHash: await bcrypt.hash(viewerPassword, 10) },
  });

  // Category name → asset tag prefix.
  const categoryPrefixes: [string, string][] = [
    ["Laptop", "LT"],
    ["Desktop", "DT"],
    ["Monitor", "MN"],
    ["UPS / Regulator", "UP"],
    ["Printer", "PR"],
    ["Scanner", "SC"],
    ["Phone", "PH"],
    ["Tablet", "TB"],
    ["Networking", "NW"],
    ["CCTV / Security", "CC"],
    ["Biometric", "BI"],
    ["Peripheral", "PE"],
    ["Other", "OT"],
  ];
  const categories: Record<string, string> = {};
  for (const [name, prefix] of categoryPrefixes) {
    const c = await db.category.upsert({ where: { name }, update: {}, create: { name, prefix } });
    categories[name] = c.id;
  }

  const branches: Record<string, string> = {};
  for (const name of ["Guayaquil", "Quito", "Cuenca", "Manta", "Machala"]) {
    branches[name] = (await db.branch.upsert({ where: { name }, update: {}, create: { name } })).id;
  }

  const locationsByBranch: [string, string][] = [
    ["Guayaquil", "HQ, floor 1"],
    ["Guayaquil", "HQ, floor 2"],
    ["Guayaquil", "Remote"],
    ["Guayaquil", "Storeroom"],
    ["Quito", "Office"],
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

  // Sample data only on an empty inventory, so re-running the seed is safe.
  if ((await db.item.count()) > 0) {
    console.log("Items already exist; skipped sample data.");
    return;
  }

  const [ana, ben, carla] = await Promise.all([
    db.person.create({
      data: { name: "Ana Torres", email: "ana.torres@example.com", jobTitle: "Designer", departmentId: departments.Comercial, branchId: branches.Guayaquil },
    }),
    db.person.create({
      data: { name: "Ben Okafor", email: "ben.okafor@example.com", jobTitle: "Backend Developer", departmentId: departments.Sistemas, branchId: branches.Guayaquil },
    }),
    db.person.create({
      data: { name: "Carla Nguyen", email: "carla.nguyen@example.com", jobTitle: "Accountant", departmentId: departments.Contabilidad, branchId: branches.Quito },
    }),
  ]);
  const by = { createdById: admin.id };

  // Laptop: bought, given to Ana, repaired, then moved to Ben.
  const laptop = await db.item.create({
    data: {
      assetTag: "LT-0001",
      serialNumber: "5CG1234XYZ",
      categoryId: categories.Laptop,
      brand: "Dell",
      model: "Latitude 5440",
      description: "14\" business laptop",
      specs: { CPU: "Intel Core i7-1365U", RAM: "16 GB", Storage: "512 GB SSD" },
      condition: "Good, 8/10. New keyboard.",
      status: "IN_USE",
      purchasePriceCents: 129900,
      purchasedAt: day("2025-02-10"),
      invoiceNumber: "INV-2025-0117",
      warrantyExpiresAt: day("2027-02-10"),
      locationId: loc["HQ, floor 2"],
    },
  });
  const anaLaptop = await db.assignment.create({
    data: { itemId: laptop.id, personId: ana.id, jobTitle: "Designer", locationId: loc["HQ, floor 1"], startedAt: day("2025-02-12"), endedAt: day("2026-03-01") },
  });
  const benLaptop = await db.assignment.create({
    data: { itemId: laptop.id, personId: ben.id, jobTitle: "Backend Developer", locationId: loc["HQ, floor 2"], startedAt: day("2026-03-01") },
  });
  await db.itemEvent.createMany({
    data: [
      { itemId: laptop.id, type: "PURCHASED", occurredAt: day("2025-02-10"), toStatus: "IN_STORAGE", ...by },
      { itemId: laptop.id, type: "ASSIGNED", occurredAt: day("2025-02-12"), personId: ana.id, assignmentId: anaLaptop.id, locationId: loc["HQ, floor 1"], fromStatus: "IN_STORAGE", toStatus: "IN_USE", ...by },
      { itemId: laptop.id, type: "STATUS_CHANGED", occurredAt: day("2025-09-03"), personId: ana.id, assignmentId: anaLaptop.id, notes: "Keyboard keys failing", fromStatus: "IN_USE", toStatus: "IN_REPAIR", ...by },
      { itemId: laptop.id, type: "REPAIRED", occurredAt: day("2025-09-20"), personId: ana.id, assignmentId: anaLaptop.id, notes: "Keyboard replaced", costCents: 8900, fromStatus: "IN_REPAIR", toStatus: "IN_USE", ...by },
      { itemId: laptop.id, type: "UNASSIGNED", occurredAt: day("2026-03-01"), personId: ana.id, assignmentId: anaLaptop.id, locationId: loc["HQ, floor 1"], notes: "Reassigned to Ben Okafor", ...by },
      { itemId: laptop.id, type: "ASSIGNED", occurredAt: day("2026-03-01"), personId: ben.id, assignmentId: benLaptop.id, locationId: loc["HQ, floor 2"], ...by },
    ],
  });

  const monitor = await db.item.create({
    data: {
      assetTag: "MN-0001",
      categoryId: categories.Monitor,
      brand: "LG",
      model: "27UL500",
      description: "27\" 4K monitor",
      specs: { Size: "27\"", Resolution: "3840×2160" },
      condition: "Screen has a dead pixel in the corner",
      status: "IN_USE",
      purchasePriceCents: 32000,
      purchasedAt: day("2024-11-05"),
      warrantyExpiresAt: day("2027-01-15"),
      locationId: loc.Remote,
    },
  });
  const carlaMonitor = await db.assignment.create({
    data: { itemId: monitor.id, personId: carla.id, jobTitle: "Accountant", locationId: loc.Remote, startedAt: day("2024-11-07") },
  });
  await db.itemEvent.createMany({
    data: [
      { itemId: monitor.id, type: "PURCHASED", occurredAt: day("2024-11-05"), toStatus: "IN_STORAGE", ...by },
      { itemId: monitor.id, type: "ASSIGNED", occurredAt: day("2024-11-07"), personId: carla.id, assignmentId: carlaMonitor.id, locationId: loc.Remote, fromStatus: "IN_STORAGE", toStatus: "IN_USE", ...by },
      { itemId: monitor.id, type: "NOTE", occurredAt: day("2025-06-14"), personId: carla.id, assignmentId: carlaMonitor.id, notes: "Screen has a dead pixel in the corner", ...by },
    ],
  });

  await db.item.create({
    data: {
      assetTag: "PH-0001",
      serialNumber: "F2LXK9ABC",
      categoryId: categories.Phone,
      brand: "Apple",
      model: "iPhone 14",
      description: "Company phone",
      specs: { Storage: "128 GB" },
      condition: "Screen not working",
      status: "IN_REPAIR",
      purchasePriceCents: 79900,
      purchasedAt: day("2025-05-20"),
      invoiceNumber: "PO-88213",
      warrantyExpiresAt: day("2026-05-20"),
      locationId: loc.Storeroom,
      events: {
        create: [
          { type: "PURCHASED", occurredAt: day("2025-05-20"), locationId: loc.Storeroom, toStatus: "IN_STORAGE", ...by },
          { type: "STATUS_CHANGED", occurredAt: day("2026-10-30"), notes: "Screen not working, sent to vendor", fromStatus: "IN_STORAGE", toStatus: "IN_REPAIR", ...by },
        ],
      },
    },
  });

  await db.item.create({
    data: {
      assetTag: "PE-0001",
      categoryId: categories.Peripheral,
      brand: "Logitech",
      model: "MX Keys",
      description: "Wireless keyboard",
      condition: "Like new",
      status: "IN_STORAGE",
      purchasePriceCents: 9999,
      purchasedAt: day("2026-08-01"),
      locationId: loc.Storeroom,
      events: {
        create: [{ type: "PURCHASED", occurredAt: day("2026-08-01"), locationId: loc.Storeroom, notes: "Like new", toStatus: "IN_STORAGE", ...by }],
      },
    },
  });

  // Shared desktop held by a department, with its monitor attached.
  const desktop = await db.item.create({
    data: {
      assetTag: "DT-0001",
      categoryId: categories.Desktop,
      brand: "Lenovo",
      model: "ThinkCentre M920s",
      description: "Cashier desktop",
      specs: { CPU: "Intel Core i5-8500", RAM: "16 GB", Storage: "480 GB SSD", AnyDesk: "123456789" },
      condition: "Good",
      status: "IN_USE",
      locationId: loc["HQ, floor 1"],
    },
  });
  const deskMonitor = await db.item.create({
    data: {
      assetTag: "MN-0002",
      categoryId: categories.Monitor,
      brand: "LG",
      model: "20MK400H",
      description: "20\" monitor",
      status: "IN_USE",
      locationId: loc["HQ, floor 1"],
      attachedToId: desktop.id,
    },
  });
  for (const item of [desktop, deskMonitor]) {
    const a = await db.assignment.create({
      data: { itemId: item.id, departmentId: departments.Caja, locationId: loc["HQ, floor 1"], startedAt: day("2025-07-01") },
    });
    await db.itemEvent.createMany({
      data: [
        { itemId: item.id, type: "PURCHASED", occurredAt: day("2025-06-20"), toStatus: "IN_STORAGE", ...by },
        { itemId: item.id, type: "ASSIGNED", occurredAt: day("2025-07-01"), assignmentId: a.id, locationId: loc["HQ, floor 1"], fromStatus: "IN_STORAGE", toStatus: "IN_USE", ...by },
      ],
    });
  }
  await db.itemEvent.createMany({
    data: [
      { itemId: deskMonitor.id, type: "ATTACHED", occurredAt: day("2025-07-01"), notes: "Attached to DT-0001", ...by },
      { itemId: desktop.id, type: "ATTACHED", occurredAt: day("2025-07-01"), notes: "MN-0002 attached", ...by },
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
    { type: "PBX", name: "PBX Guayaquil", identifier: "Contract 44140927", vendorId: vendors.CNT, branchId: branches.Guayaquil, costCents: 8091, billingMonths: 1 },
    day("2024-01-15"),
  );
  for (const [n, number] of [["Reception", "042273291"], ["Accounting", "045262671"]] as const) {
    await service(
      { type: "LANDLINE", name: `PBX line ${n}`, identifier: number, parentId: pbx.id, vendorId: vendors.CNT, branchId: branches.Guayaquil, costCents: 1463, billingMonths: 1 },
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
    { type: "DOMAIN", name: "Company domain", identifier: "example.ec", vendorId: vendors["NIC.ec"], costCents: 3500, billingMonths: 12, renewsAt: soon, paymentMethod: "Credit card" },
    day("2023-06-01"),
  );
  const lease = await service(
    { type: "PRINTER_LEASE", name: "Printer contract 2024", vendorId: vendors["Kyocera Leasing"], branchId: branches.Guayaquil, costCents: 45000, billingMonths: 1 },
    day("2024-02-01"),
  );
  await db.item.create({
    data: {
      assetTag: "PR-0001",
      categoryId: categories.Printer,
      brand: "Kyocera",
      model: "PA5500x",
      description: "Network laser printer (leased)",
      status: "IN_USE",
      ownership: "LEASED",
      contractId: lease.id,
      locationId: loc["HQ, floor 2"],
      events: { create: [{ type: "PURCHASED", occurredAt: day("2024-02-01"), locationId: loc["HQ, floor 2"], toStatus: "IN_STORAGE", ...by }] },
    },
  });

  // Keep auto-generated tags after the hand-written sample ones.
  for (const [name, used] of [["Laptop", 1], ["Monitor", 2], ["Phone", 1], ["Peripheral", 1], ["Desktop", 1], ["Printer", 1]] as const) {
    await db.category.update({ where: { id: categories[name] }, data: { tagCounter: used } });
  }

  console.log(`Seeded users (${adminEmail}, ${viewerEmail}), categories, branches, locations, departments, 3 people, 7 items and 6 services.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
