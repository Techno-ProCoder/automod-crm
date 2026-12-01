// Data for the interactive hero floating modules + homepage SEO sections.
// Positions are expressed as % of the stage (left/top of the card center anchor)
// plus an inward offset (dx/dy in px) used for the scroll "fly-out" entrance.

// Each module has:
//   start        -> initial position (% of stage), clustered near the car on the right
//   pos          -> final orbit position (% of stage)
//   startOpacity -> visibility at the top of the page (preview cards > 0)
//   appear       -> scroll window over which opacity animates to 1
// Cards interpolate start -> pos over the first half of the scroll.
export const HERO_MODULES = [
  {
    id: "work-orders",
    title: "Work Orders",
    icon: "clipboard",
    start: { left: 54, top: 14 },
    pos: { left: 8, top: 16 },
    startOpacity: 0.95,
    appear: [0, 0.45],
    type: "rows",
    rows: [
      { label: "Open jobs", value: 24, pill: { text: "Live", cls: "am-pill-amber" } },
      { label: "In progress", value: 11, pill: { text: "Active", cls: "am-pill-green" } },
      { label: "Completed", value: 86 },
    ],
  },
  {
    id: "inspection",
    title: "Vehicle Inspection",
    icon: "shield",
    start: { left: 66, top: 10 },
    pos: { left: 38, top: 8 },
    startOpacity: 0.95,
    appear: [0, 0.45],
    type: "donut",
    donut: 92,
    checklist: ["Engine", "Brakes", "Tyres", "Battery"],
  },
  {
    id: "customers",
    title: "Customer Management",
    icon: "users",
    start: { left: 79, top: 16 },
    pos: { left: 70, top: 14 },
    startOpacity: 0.95,
    appear: [0, 0.45],
    type: "people",
    people: [
      { name: "John Smith", initials: "JS", meta: "PPF · Full body" },
      { name: "Emily Davis", initials: "ED", meta: "Detailing" },
      { name: "Michael Brown", initials: "MB", meta: "Ceramic 5yr" },
    ],
  },
  {
    id: "inventory",
    title: "Inventory Tracking",
    icon: "box",
    start: { left: 52, top: 61 },
    pos: { left: 6, top: 52 },
    startOpacity: 0.95,
    appear: [0, 0.45],
    type: "bars",
    bars: [40, 65, 50, 80, 60, 95, 72],
    rows: [
      { label: "Total items", value: 1245 },
      { label: "Low stock", value: 23, pill: { text: "Alert", cls: "am-pill-red" } },
    ],
  },
  {
    id: "technicians",
    title: "Technician Assignment",
    icon: "wrench",
    start: { left: 88, top: 61 },
    pos: { left: 72, top: 50 },
    startOpacity: 0.95,
    appear: [0, 0.45],
    type: "tech",
    tech: [
      { name: "James Anderson", initials: "JA", status: { text: "Busy", cls: "am-pill-red" } },
      { name: "David Wilson", initials: "DW", status: { text: "In progress", cls: "am-pill-amber" } },
      { name: "Robert Taylor", initials: "RT", status: { text: "Available", cls: "am-pill-green" } },
    ],
  },
  {
    id: "service-history",
    title: "Service History",
    icon: "clock",
    start: { left: 76, top: 67 },
    pos: { left: 64, top: 78 },
    startOpacity: 0.95,
    appear: [0, 0.45],
    type: "timeline",
    timeline: [
      { d: "20/05", t: "Oil Change" },
      { d: "15/04", t: "Brake Inspection" },
      { d: "10/03", t: "Wheel Alignment" },
    ],
  },
  {
    id: "reports",
    title: "Reports & Analytics",
    icon: "chart",
    start: { left: 64, top: 67 },
    pos: { left: 10, top: 80 },
    startOpacity: 0.95,
    appear: [0, 0.45],
    type: "revenue",
    revenue: "24,75,000",
    delta: "+18.6%",
    spark: [30, 45, 38, 60, 52, 78, 70, 90],
  },
];

export const PAIN_POINTS = [
  { icon: "users", title: "Leads get missed", text: "Enquiries come from calls, walk-ins, Meta ads, WhatsApp and referrals, but there is no single place to track them." },
  { icon: "clock", title: "Jobs get delayed", text: "Owners often discover delays only after a customer follows up or complains." },
  { icon: "wrench", title: "Staff updates stay scattered", text: "Technicians, desk teams and managers use separate chats, calls and registers." },
  { icon: "box", title: "Inventory is never fully visible", text: "Products are used on jobs, but stock updates happen late or manually." },
  { icon: "shield", title: "Customers keep calling", text: "Customers do not know whether their vehicle is waiting, in progress, under inspection or ready." },
  { icon: "chart", title: "Owners lack real-time control", text: "Multi-location businesses struggle to know which branch performs well and where delays happen." },
];

export const PRODUCT_FEATURES = [
  { icon: "users", t: "Lead Management" },
  { icon: "calendar", t: "Booking Management" },
  { icon: "clipboard", t: "Digital Job Cards" },
  { icon: "wrench", t: "Technician Assignment" },
  { icon: "grid", t: "Bay Status Tracking" },
  { icon: "shield", t: "Customer Updates" },
  { icon: "box", t: "Inventory Management" },
  { icon: "chart", t: "Reports & Analytics" },
];

export const SOLUTIONS = [
  { title: "Car Detailing Studios", text: "Manage detailing packages, customer bookings, technician allocation, job status and repeat follow-ups." },
  { title: "PPF Installation Shops", text: "Track multi-day PPF jobs, installer assignments, material usage, job stages and customer updates." },
  { title: "Ceramic Coating Centres", text: "Manage long-duration coating jobs, curing timelines, package selection and delivery schedules." },
  { title: "Window Tinting Shops", text: "Track tinting jobs, film usage, technician allocation and appointment slots." },
  { title: "Car Accessory Stores", text: "Manage accessory enquiries, installation jobs, product inventory and staff assignments." },
  { title: "Multi-location Brands", text: "See jobs, revenue, delays, staff performance and customer experience across all branches." },
];

export const WORKFLOW = [
  { t: "Capture the lead", d: "Add enquiries from calls, walk-ins, social media, website forms or referrals." },
  { t: "Create the booking", d: "Schedule the customer, assign the service and add expected delivery time." },
  { t: "Generate the job card", d: "Record customer details, vehicle details, selected services, notes and assigned staff." },
  { t: "Track job progress", d: "Move the vehicle through stages like waiting, in progress, inspection and ready." },
  { t: "Update the customer", d: "Send timely updates instead of waiting for customers to call." },
  { t: "Close with reports", d: "Track revenue, delays, staff performance and service-wise trends." },
];

export const COMPARE = [
  ["Built for sales pipelines", "Built for automotive workflows"],
  ["Tracks contacts and deals", "Tracks leads, vehicles, jobs and services"],
  ["No bay or technician view", "Bay, technician and job status tracking"],
  ["Limited operational visibility", "Real-time operations dashboard"],
  ["Not designed for inventory usage", "Stock and material usage tracking"],
  ["No service-stage customer updates", "Customer updates by job milestone"],
];

export const REPORT_METRICS = [
  { val: 142, suffix: "", label: "Jobs today" },
  { val: 38, suffix: "", label: "Jobs in progress" },
  { val: 104, suffix: "", label: "Jobs completed" },
  { val: 24.75, prefix: "₹", suffix: "L", label: "Revenue today", decimals: 2 },
  { val: 7, suffix: "", label: "Delayed jobs" },
  { val: 96, suffix: "%", label: "On-time delivery" },
];

export const FAQ = [
  { q: "What is AutoMOD CRM?", a: "AutoMOD CRM is automotive CRM software built for detailing studios, PPF shops, tinting centres, car accessory stores, modification workshops and multi-location automotive businesses." },
  { q: "Can AutoMOD CRM replace Excel and WhatsApp tracking?", a: "Yes. AutoMOD CRM helps replace scattered Excel sheets, manual registers and WhatsApp updates with a centralized system for leads, jobs, staff, inventory and reports." },
  { q: "Is AutoMOD CRM only for car detailing businesses?", a: "No. It can be used by detailing studios, PPF shops, ceramic coating centres, tinting shops, accessory stores and modification workshops." },
  { q: "Does AutoMOD CRM support multiple locations?", a: "Yes. AutoMOD CRM is designed for businesses that need visibility across multiple branches, teams and workflows." },
  { q: "Does AutoMOD CRM include inventory management?", a: "Yes. It can help track product usage, low stock, restocking and inter-store transfers." },
];
