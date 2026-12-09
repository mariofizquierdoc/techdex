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

  const categoryNames = ["Laptop", "Desktop", "Monitor", "Phone", "Tablet", "Peripheral", "Networking", "Other"];
  const categories: Record<string, string> = {};
  for (const name of categoryNames) {
    const c = await db.category.upsert({ where: { name }, update: {}, create: { name } });
    categories[name] = c.id;
  }

  const locationNames = ["HQ, floor 1", "HQ, floor 2", "Remote", "Storeroom"];
  const loc: Record<string, string> = {};
  for (const name of locationNames) {
    const l = await db.location.upsert({ where: { name }, update: {}, create: { name } });
    loc[name] = l.id;
  }

  // Sample data only on an empty inventory, so re-running the seed is safe.
  if ((await db.item.count()) > 0) {
    console.log("Items already exist; skipped sample data.");
    return;
  }

  const [ana, ben, carla] = await Promise.all([
    db.person.create({ data: { name: "Ana Torres", email: "ana.torres@example.com", jobTitle: "Designer" } }),
    db.person.create({ data: { name: "Ben Okafor", email: "ben.okafor@example.com", jobTitle: "Backend Developer" } }),
    db.person.create({ data: { name: "Carla Nguyen", email: "carla.nguyen@example.com", jobTitle: "Accountant" } }),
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
      assetTag: "PR-0001",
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

  console.log(`Seeded users (${adminEmail}, ${viewerEmail}), categories, 4 locations, 3 people and 4 items.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
