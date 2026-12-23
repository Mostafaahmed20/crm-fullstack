/**
 * Fills the CRM with a demo world: one demo account and a small, realistic set of clients,
 * requests, quotations and sales that belong to it.
 *
 * Everything this script writes is marked `demo: true`. The demo account sees only those records
 * and real accounts never see them, so this data can live beside the agency's own data safely.
 *
 * Run:  DEMO_PASSWORD=... pnpm --filter @trello/server run seed:demo
 * Re-running is safe: it replaces the demo world and touches nothing else.
 */
import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "../db.js";
// The demo flag is added to every schema by this plugin; load it before the models compile.
import "../lib/demoScope.js";
import { User } from "../models/User.js";
import { Board } from "../models/Board.js";
import { List } from "../models/List.js";
import { Card } from "../models/Card.js";
import { CustomerProfile } from "../models/CustomerProfile.js";
import { Quotation } from "../models/Quotation.js";
import { Order } from "../models/Order.js";
import { OrderPayment } from "../models/OrderPayment.js";

const DEMO_EMAIL = (process.env.DEMO_EMAIL || "test1@gmail.com").toLowerCase();
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "";

const DEMO_ONLY = { demo: true } as const;

const day = 24 * 60 * 60 * 1000;
const now = Date.now();
const at = (offsetDays: number, hour = 10) => {
  const d = new Date(now + offsetDays * day);
  d.setHours(hour, 0, 0, 0);
  return d;
};

/** Collections that hold demo records, so a re-run starts from a clean demo world. */
const DEMO_COLLECTIONS = [
  OrderPayment,
  Order,
  Quotation,
  Card,
  List,
  Board,
  CustomerProfile,
] as unknown as mongoose.Model<any>[];

type SeedCustomer = {
  key: string;
  customerName: string;
  agencyName: string;
  phone: string;
  email: string;
  country: string;
  language: string;
  location: string;
  decisionRole: string;
};

const CUSTOMERS: SeedCustomer[] = [
  {
    key: "ufuq",
    customerName: "عبدالله العتيبي",
    agencyName: "شركة الأفق للسفر والسياحة",
    phone: "+966500000101",
    email: "booking@alofuq-demo.example",
    country: "السعودية",
    language: "العربية",
    location: "الرياض",
    decisionRole: "Owner",
  },
  {
    key: "durra",
    customerName: "منى الحربي",
    agencyName: "مكتب درة الخليج للسفر",
    phone: "+966500000102",
    email: "mona@durrat-demo.example",
    country: "السعودية",
    language: "العربية",
    location: "جدة",
    decisionRole: "Manager",
  },
  {
    key: "nasma",
    customerName: "سلطان الدوسري",
    agencyName: "وكالة نسمة الشرق",
    phone: "+966500000103",
    email: "sultan@nasmat-demo.example",
    country: "السعودية",
    language: "العربية",
    location: "الدمام",
    decisionRole: "Decision Maker",
  },
  {
    key: "nokhba",
    customerName: "ريم القحطاني",
    agencyName: "رحلات النخبة",
    phone: "+966500000104",
    email: "reem@elitejourneys-demo.example",
    country: "السعودية",
    language: "العربية",
    location: "الرياض",
    decisionRole: "Operations",
  },
  {
    key: "haramain",
    customerName: "أحمد الشريف",
    agencyName: "مؤسسة بوابة الحرمين",
    phone: "+966500000105",
    email: "ahmed@haramain-gate-demo.example",
    country: "السعودية",
    language: "العربية",
    location: "مكة المكرمة",
    decisionRole: "Group Admin",
  },
  {
    key: "rawae",
    customerName: "خالد العمري",
    agencyName: "روائع السفر",
    phone: "+966500000106",
    email: "khaled@rawae-demo.example",
    country: "السعودية",
    language: "العربية",
    location: "أبها",
    decisionRole: "Sales",
  },
  {
    key: "somow",
    customerName: "لطيفة الزهراني",
    agencyName: "سمو الأصالة للسياحة",
    phone: "+966500000107",
    email: "latifa@somow-demo.example",
    country: "السعودية",
    language: "العربية",
    location: "الخبر",
    decisionRole: "Travel Consultant",
  },
];

async function seedUser() {
  const existing = await User.findOne({ email: DEMO_EMAIL });
  if (existing) {
    existing.username = existing.username || "Demo — TaskFlow CRM";
    existing.role = "demo";
    existing.workflowRoles = ["sales", "operations"];
    existing.emailVerified = true;
    existing.isActive = true;
    existing.mustChangePassword = false;
    if (DEMO_PASSWORD) existing.password = DEMO_PASSWORD;
    existing.set("demo", true);
    await existing.save();
    return existing;
  }

  if (!DEMO_PASSWORD) {
    throw new Error("DEMO_PASSWORD is required to create the demo account");
  }

  const user = new User({
    username: "Demo — TaskFlow CRM",
    email: DEMO_EMAIL,
    password: DEMO_PASSWORD,
    role: "demo",
    workflowRoles: ["sales", "operations"],
    authProvider: "local",
    emailVerified: true,
    isActive: true,
  });
  user.set("demo", true);
  await user.save();
  return user;
}

async function wipeDemoWorld() {
  for (const model of DEMO_COLLECTIONS) {
    await model.deleteMany(DEMO_ONLY);
  }
}

async function main() {
  await connectDB();

  const demoUser = await seedUser();
  await wipeDemoWorld();

  const owner = demoUser._id;

  // ---- Clients -----------------------------------------------------------------------------
  const customers = new Map<string, any>();
  for (const seed of CUSTOMERS) {
    const doc = new CustomerProfile({
      owner,
      customerName: seed.customerName,
      agencyName: seed.agencyName,
      phone: seed.phone,
      email: seed.email,
      country: seed.country,
      language: seed.language,
      location: seed.location,
      decisionRole: seed.decisionRole as any,
      bookingValue: "50,000 – 150,000 SAR / سنة",
    });
    doc.set("demo", true);
    await doc.save();
    customers.set(seed.key, doc);
  }

  // ---- The board the requests live on ------------------------------------------------------
  const board = new Board({
    title: "حجوزات ومناسك — تجريبي",
    description: "لوحة تجريبية تحتوي على طلبات حجوزات وعروض وأوردرات وهمية لتجربة النظام.",
    background: "emerald",
    owner,
    members: [{ user: owner, role: "admin" }],
    labels: [
      { color: "green", text: "عمرة" },
      { color: "blue", text: "حجوزات فنادق" },
      { color: "orange", text: "تذاكر طيران" },
      { color: "purple", text: "عرض سعر" },
    ],
  });
  board.set("demo", true);
  await board.save();

  const listSpecs = [
    { title: "طلبات جديدة", position: 0 },
    { title: "عروض مرسلة", position: 1 },
    { title: "بانتظار رد العميل", position: 2 },
    { title: "مؤكدة", position: 3 },
    { title: "ملغاة", position: 4 },
  ];
  const lists: Record<string, any> = {};
  for (const spec of listSpecs) {
    const list = new List({ title: spec.title, board: board._id, position: spec.position, archived: false });
    list.set("demo", true);
    await list.save();
    lists[spec.title] = list;
  }

  // ---- Requests (cases) -------------------------------------------------------------------
  type SeedCard = {
    title: string;
    list: string;
    description: string;
    customer: string;
    destination: string;
    travelers: number;
    services: ("Flight" | "Hotel" | "Tour" | "Transfer" | "Other")[];
    hotelName?: string;
    status: string;
    salesStage: string;
    budget: number;
    travelDates: string;
    priority: string;
    checkIn?: number;
    checkOut?: number;
    followUpInDays?: number;
    labelText: string;
    labelColor: string;
  };

  const cardSpecs: SeedCard[] = [
    {
      title: "عمرة — عائلة العتيبي — 4 أفراد",
      list: "طلبات جديدة",
      description: "طلب عمرة لعائلة من 4 أفراد، إقامة قريبة من الحرم 6 ليالٍ، والوصول 12 يناير.",
      customer: "ufuq",
      destination: "مكة المكرمة",
      travelers: 4,
      services: ["Hotel", "Transfer"],
      hotelName: "فندق دار التوحيد إنتركونتيننتال (عرض)",
      status: "New",
      salesStage: "New",
      budget: 18000,
      travelDates: "12 – 18 يناير 2027",
      priority: "High",
      checkIn: 18,
      checkOut: 24,
      labelText: "عمرة",
      labelColor: "green",
    },
    {
      title: "حجز فندق — منى الحربي — جدة 3 ليالٍ",
      list: "طلبات جديدة",
      description: "سيدة أعمال، تحتاج فندق 5 نجوم على الكورنيش مع إفطار ومواصلات المطار.",
      customer: "durra",
      destination: "جدة",
      travelers: 2,
      services: ["Hotel", "Transfer"],
      hotelName: "فندق ريتز كارلتون جدة (عرض)",
      status: "New",
      salesStage: "Contacted",
      budget: 6500,
      travelDates: "5 – 8 فبراير 2027",
      priority: "Medium",
      checkIn: 42,
      checkOut: 45,
      labelText: "حجوزات فنادق",
      labelColor: "blue",
    },
    {
      title: "عرض سعر — سلطان الدوسري — المدينة المنورة",
      list: "عروض مرسلة",
      description: "برنامج 5 ليالٍ في المدينة المنورة يشمل الفندق والتنقلات من مطار الأمير محمد بن عبدالعزيز.",
      customer: "nasma",
      destination: "المدينة المنورة",
      travelers: 6,
      services: ["Hotel", "Transfer"],
      hotelName: "فندق بولمان Zamzam (عرض)",
      status: "Pending Client",
      salesStage: "Quoted",
      budget: 14000,
      travelDates: "20 – 25 يناير 2027",
      priority: "High",
      checkIn: 26,
      checkOut: 31,
      followUpInDays: 1,
      labelText: "عرض سعر",
      labelColor: "purple",
    },
    {
      title: "تذاكر طيران — رحلات النخبة — الرياض / القاهرة",
      list: "بانتظار رد العميل",
      description: "6 تذاكر ذهاب وعودة على الخطوط السعودية، مرنة التغيير، درجة الضيافة.",
      customer: "nokhba",
      destination: "القاهرة",
      travelers: 6,
      services: ["Flight"],
      status: "Pending Client",
      salesStage: "Follow-up",
      budget: 21000,
      travelDates: "2 – 9 مارس 2027",
      priority: "Medium",
      followUpInDays: 2,
      labelText: "تذاكر طيران",
      labelColor: "orange",
    },
    {
      title: "عمرة — مؤسسة بوابة الحرمين — مجموعة 12 فرداً",
      list: "بانتظار رد العميل",
      description: "مجموعة من 12 فرداً، إقامة 4 ليالٍ بمكة و3 بالمدينة، مع وجبات ومشرف.",
      customer: "haramain",
      destination: "مكة المكرمة والمدينة المنورة",
      travelers: 12,
      services: ["Hotel", "Transfer", "Tour"],
      hotelName: "فندق سويس أوتيل المقام",
      status: "Pending Client",
      salesStage: "Quoted",
      budget: 62000,
      travelDates: "28 يناير – 4 فبراير 2027",
      priority: "High",
      checkIn: 34,
      checkOut: 41,
      followUpInDays: 1,
      labelText: "عمرة",
      labelColor: "green",
    },
    {
      title: "حجز فندق مؤكد — خالد العمري — أبها",
      list: "مؤكدة",
      description: "فندق 4 نجوم 4 ليالٍ في أبها، تم استلام الدفعة كاملة وإصدار قسيمة الحجز.",
      customer: "rawae",
      destination: "أبها",
      travelers: 3,
      services: ["Hotel"],
      hotelName: "فندق أبها بالاس",
      status: "Completed",
      salesStage: "Won",
      budget: 7400,
      travelDates: "8 – 12 يناير 2027",
      priority: "Medium",
      checkIn: 14,
      checkOut: 18,
      labelText: "حجوزات فنادق",
      labelColor: "blue",
    },
    {
      title: "عمرة مؤكدة — لطيفة الزهراني — 5 أفراد",
      list: "مؤكدة",
      description: "حجز مؤكد بمكة 7 ليالٍ مع النقل من مطار جدة، تم تحصيل 60% من القيمة.",
      customer: "somow",
      destination: "مكة المكرمة",
      travelers: 5,
      services: ["Hotel", "Transfer"],
      hotelName: "فندق العنوان ريزيدنس",
      status: "Completed",
      salesStage: "Won",
      budget: 27500,
      travelDates: "15 – 22 يناير 2027",
      priority: "High",
      checkIn: 21,
      checkOut: 28,
      labelText: "عمرة",
      labelColor: "green",
    },
    {
      title: "طلب ملغي — منى الحربي — جزر المالديف",
      list: "ملغاة",
      description: "العميل ألغى الطلب لتغيير موعد السفر، لم يتم إصدار أي تذاكر.",
      customer: "durra",
      destination: "المالديف",
      travelers: 2,
      services: ["Hotel", "Flight"],
      status: "Cancelled",
      salesStage: "Lost",
      budget: 32000,
      travelDates: "1 – 8 مارس 2027",
      priority: "Low",
      labelText: "عرض سعر",
      labelColor: "purple",
    },
    {
      title: "عرض جديد — عبدالله العتيبي — عمرة رجب",
      list: "طلبات جديدة",
      description: "طلب مبدئي لعمرة في رجب، بانتظار تأكيد عدد الأفراد ودرجة الفندق.",
      customer: "ufuq",
      destination: "مكة المكرمة",
      travelers: 2,
      services: ["Hotel", "Flight"],
      status: "New",
      salesStage: "New",
      budget: 9000,
      travelDates: "10 – 15 فبراير 2027",
      priority: "Low",
      followUpInDays: 3,
      labelText: "عمرة",
      labelColor: "green",
    },
  ];

  const cards: any[] = [];
  for (let index = 0; index < cardSpecs.length; index += 1) {
    const spec = cardSpecs[index];
    const customer = customers.get(spec.customer)!;
    const list = lists[spec.list];
    const card = new Card({
      kind: "ticket",
      title: spec.title,
      subject: spec.title,
      description: spec.description,
      requester: customer.customerName,
      customerPhone: customer.phone,
      customerEmail: customer.email,
      agencyName: customer.agencyName,
      destination: spec.destination,
      travelerCount: spec.travelers,
      travelServices: spec.services,
      hotelName: spec.hotelName || "",
      supplierName: spec.hotelName ? "مورد تجريبي — Demo Supplier" : "",
      type: "Booking request",
      status: spec.status,
      salesStage: spec.salesStage,
      qualificationStatus: "Qualified",
      leadNeed: spec.description,
      leadBudget: spec.budget,
      travelDates: spec.travelDates,
      priority: spec.priority,
      group: "Sales",
      source: "WhatsApp",
      channel: "WhatsApp",
      checkInDate: spec.checkIn ? at(spec.checkIn, 14) : undefined,
      checkOutDate: spec.checkOut ? at(spec.checkOut, 12) : undefined,
      followUpAt: spec.followUpInDays ? at(spec.followUpInDays, 11) : undefined,
      followUpChannel: "WhatsApp",
      followUpNote: spec.followUpInDays ? "متابعة السعر مع العميل" : "",
      dueDate: at(index + 1, 17),
      dueComplete: spec.status === "Completed",
      completedAt: spec.status === "Completed" ? at(-1, 16) : undefined,
      list: list._id,
      creator: owner,
      agent: owner,
      members: [owner],
      position: index,
      labels: [{ color: spec.labelColor, text: spec.labelText }],
      accountingStatus: spec.status === "Completed" ? "Ready for accounting" : "Not ready",
      slaStatus: "Met",
      slaStartedAt: at(-index, 9),
      slaDueAt: at(-index + 1, 9),
      comments: [
        {
          text: "تم استلام الطلب من العميل على الواتساب وتأكيد التواريخ.",
          author: owner,
          createdAt: at(-index, 11),
        },
      ],
      checklists: [
        {
          title: "خطوات الحجز",
          items: [
            { text: "تأكيد التواريخ", completed: true },
            { text: "إرسال عرض السعر", completed: spec.list !== "طلبات جديدة" },
            { text: "استلام الدفعة", completed: spec.status === "Completed" },
          ],
        },
      ],
    });
    card.set("demo", true);
    await card.save();
    cards.push(card);
  }

  // ---- Quotations --------------------------------------------------------------------------
  const quotationSpecs: Array<{
    card: number;
    status: "Draft" | "Sent" | "Accepted" | "Rejected" | "Expired";
    notes: string;
    lines: Array<{ serviceType: "Flight" | "Hotel" | "Tour" | "Transfer" | "Other"; description: string; supplierName?: string; quantity: number; netRate: number; sellingRate: number }>;
  }> = [
    {
      card: 2,
      status: "Sent",
      notes: "العرض ساري 5 أيام من تاريخ الإرسال.",
      lines: [
        { serviceType: "Hotel", description: "فندق بولمان Zamzam — غرفة رباعية 5 ليالٍ", supplierName: "Demo Supplier", quantity: 5, netRate: 620, sellingRate: 780 },
        { serviceType: "Transfer", description: "استقبال من مطار المدينة — فان", supplierName: "Demo Transport", quantity: 1, netRate: 180, sellingRate: 260 },
      ],
    },
    {
      card: 3,
      status: "Sent",
      notes: "تذاكر قابلة للتغيير مع فرق سعر.",
      lines: [
        { serviceType: "Flight", description: "الرياض — القاهرة — الرياض، الضيافة", supplierName: "Demo Air", quantity: 6, netRate: 2450, sellingRate: 2850 },
      ],
    },
    {
      card: 4,
      status: "Sent",
      notes: "يشمل مشرفاً ووجبات كاملة.",
      lines: [
        { serviceType: "Hotel", description: "سويس أوتيل المقام — 4 ليالٍ مكة + 3 ليالٍ المدينة", supplierName: "Demo Supplier", quantity: 12, netRate: 1350, sellingRate: 1620 },
        { serviceType: "Transfer", description: "نقل داخلي مكة/المدينة — باص 30 راكباً", supplierName: "Demo Transport", quantity: 2, netRate: 950, sellingRate: 1250 },
      ],
    },
    {
      card: 5,
      status: "Accepted",
      notes: "تم قبول العرض وإصدار القسيمة.",
      lines: [
        { serviceType: "Hotel", description: "فندق أبها بالاس — 4 ليالٍ مع الإفطار", supplierName: "Demo Supplier", quantity: 4, netRate: 620, sellingRate: 800 },
      ],
    },
    {
      card: 6,
      status: "Accepted",
      notes: "تحصيل 60% مقدم والباقي قبل الوصول.",
      lines: [
        { serviceType: "Hotel", description: "العنوان ريزيدنس — 7 ليالٍ، غرفتان", supplierName: "Demo Supplier", quantity: 7, netRate: 980, sellingRate: 1180 },
        { serviceType: "Transfer", description: "مطار جدة — مكة (ذهاب وعودة)", supplierName: "Demo Transport", quantity: 2, netRate: 240, sellingRate: 320 },
      ],
    },
    {
      card: 0,
      status: "Draft",
      notes: "بانتظار تأكيد أسعار الفندق من المورد.",
      lines: [
        { serviceType: "Hotel", description: "دار التوحيد — 6 ليالٍ قريبة من الحرم", supplierName: "Demo Supplier", quantity: 6, netRate: 1450, sellingRate: 1720 },
      ],
    },
  ];

  for (const spec of quotationSpecs) {
    const quotation = new Quotation({
      card: cards[spec.card]._id,
      version: 1,
      status: spec.status,
      currency: "SAR",
      lines: spec.lines,
      notes: spec.notes,
      createdBy: owner,
      sentAt: spec.status === "Draft" ? undefined : at(-3, 12),
      acceptedAt: spec.status === "Accepted" ? at(-2, 15) : undefined,
    });
    quotation.set("demo", true);
    await quotation.save();
    if (spec.status === "Accepted") {
      await Card.updateOne({ _id: cards[spec.card]._id }, { $set: { salesStage: "Won", accountingStatus: "Ready for accounting" } });
    }
  }

  // ---- Sales (orders) ----------------------------------------------------------------------
  type SeedOrder = {
    card: number;
    customer: string;
    status: "confirmed" | "partially_paid" | "reserved" | "cancelled";
    travelDaysFromNow: number;
    items: Array<{ productType: "flight" | "hotel" | "package" | "transfer" | "insurance" | "activity" | "other"; description: string; quantity: number; salePrice: number; supplierCost: number }>;
    paidRatio: number;
    paymentType: "full" | "deposit" | "balance" | "other";
  };

  const orderSpecs: SeedOrder[] = [
    {
      card: 5,
      customer: "rawae",
      status: "confirmed",
      travelDaysFromNow: 14,
      paidRatio: 1,
      paymentType: "full",
      items: [
        { productType: "hotel", description: "فندق أبها بالاس — 4 ليالٍ، 3 غرف", quantity: 4, salePrice: 2000, supplierCost: 1550 },
        { productType: "transfer", description: "استقبال من مطار أبها", quantity: 1, salePrice: 400, supplierCost: 240 },
      ],
    },
    {
      card: 6,
      customer: "somow",
      status: "partially_paid",
      travelDaysFromNow: 21,
      paidRatio: 0.6,
      paymentType: "deposit",
      items: [
        { productType: "hotel", description: "العنوان ريزيدنس — 7 ليالٍ، غرفتان", quantity: 14, salePrice: 1180, supplierCost: 980 },
        { productType: "transfer", description: "مطار جدة — مكة ذهاب وعودة", quantity: 2, salePrice: 320, supplierCost: 240 },
      ],
    },
    {
      card: 4,
      customer: "haramain",
      status: "reserved",
      travelDaysFromNow: 34,
      paidRatio: 0,
      paymentType: "other",
      items: [
        { productType: "hotel", description: "سويس أوتيل المقام — 4 ليالٍ مكة", quantity: 12, salePrice: 1620, supplierCost: 1350 },
        { productType: "hotel", description: "فندق المدينة — 3 ليالٍ", quantity: 12, salePrice: 1180, supplierCost: 960 },
        { productType: "transfer", description: "باص مكة/المدينة", quantity: 2, salePrice: 1250, supplierCost: 950 },
      ],
    },
    {
      card: 7,
      customer: "durra",
      status: "cancelled",
      travelDaysFromNow: 66,
      paidRatio: 0,
      paymentType: "other",
      items: [
        { productType: "package", description: "برنامج المالديف — 7 ليالٍ (ملغي)", quantity: 1, salePrice: 32000, supplierCost: 26500 },
      ],
    },
  ];

  const createdOrders: any[] = [];
  for (let index = 0; index < orderSpecs.length; index += 1) {
    const spec = orderSpecs[index];
    const customer = customers.get(spec.customer)!;
    const saleSubtotal = spec.items.reduce((sum, item) => sum + item.quantity * item.salePrice, 0);
    const supplierCost = spec.items.reduce((sum, item) => sum + item.quantity * item.supplierCost, 0);
    const amountPaid = Math.round(saleSubtotal * spec.paidRatio * 100) / 100;

    const order = new Order({
      orderNumber: `DEMO-${1001 + index}`,
      customerId: customer._id,
      customerNameSnapshot: customer.customerName,
      ownerId: owner,
      currency: "SAR",
      status: spec.status,
      accountingStatus: spec.status === "cancelled" ? "closed" : spec.status === "confirmed" ? "received" : "not_ready",
      salesChannel: "direct",
      saleSubtotal,
      taxes: 0,
      serviceFees: 0,
      markup: 0,
      discounts: 0,
      supplierCost,
      supplierTaxes: 0,
      paymentFees: 0,
      amountPaid,
      coveringStatus: spec.status === "confirmed" ? "Paid by VCC" : "Requested",
      source: "manual",
      travelDate: at(spec.travelDaysFromNow, 9),
      items: spec.items.map((item) => ({
        productType: item.productType,
        description: item.description,
        quantity: item.quantity,
        salePrice: item.salePrice,
        supplierCost: item.supplierCost,
        status: spec.status === "cancelled" ? "cancelled" : "confirmed",
        serviceStart: at(spec.travelDaysFromNow, 9),
        serviceEnd: at(spec.travelDaysFromNow + 4, 9),
        supplierReference: "DEMO-SUP-REF",
      })),
      statusHistory: [
        { status: "quoted", reason: "created in demo seed", changedAt: at(-6, 10) },
        { status: spec.status, reason: "demo seed", changedAt: at(-2, 12) },
      ],
    });
    order.set("demo", true);
    await order.save();
    createdOrders.push(order);

    if (amountPaid > 0) {
      const payment = new OrderPayment({
        orderId: order._id,
        paymentMethod: "bank_transfer",
        paymentReference: `DEMO-PAY-${2001 + index}`,
        paymentType: spec.paymentType,
        amount: amountPaid,
        currency: "SAR",
        status: "posted",
        paidAt: at(-1, 13),
        notes: "دفعة تجريبية",
        attachments: [],
      });
      payment.set("demo", true);
      await payment.save();
    }
    if (spec.status === "partially_paid") {
      const pending = new OrderPayment({
        orderId: order._id,
        paymentMethod: "bank_transfer",
        paymentType: "balance",
        amount: Math.round((saleSubtotal - amountPaid) * 100) / 100,
        currency: "SAR",
        status: "pending",
        notes: "الباقي قبل الوصول",
        attachments: [],
      });
      pending.set("demo", true);
      await pending.save();
    }
  }

  // Backdate the demo world a little so screens show history rather than one single moment.
  for (let index = 0; index < cards.length; index += 1) {
    await Card.collection.updateOne(
      { _id: cards[index]._id },
      { $set: { createdAt: at(-(9 - index), 10), updatedAt: at(-1, 16) } }
    );
  }
  for (let index = 0; index < createdOrders.length; index += 1) {
    await Order.collection.updateOne(
      { _id: createdOrders[index]._id },
      { $set: { createdAt: at(-(7 - index), 11), updatedAt: at(-1, 15) } }
    );
  }

  const counts = {
    clients: await CustomerProfile.countDocuments(DEMO_ONLY),
    boards: await Board.countDocuments(DEMO_ONLY),
    cases: await Card.countDocuments(DEMO_ONLY),
    quotations: await Quotation.countDocuments(DEMO_ONLY),
    orders: await Order.countDocuments(DEMO_ONLY),
    payments: await OrderPayment.countDocuments(DEMO_ONLY),
  };

  console.log(JSON.stringify({ demoUser: DEMO_EMAIL, userId: String(demoUser._id), counts }, null, 2));
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error("Demo seed failed:", error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
