export function formatPnr(booking) {
  const bookingId = booking?.id || booking?.booking_id;
  return bookingId ? `#CHL-${String(bookingId).slice(-6).toUpperCase()}` : "Booking reference unavailable";
}

export function getRouteDuration(bus) {
  const route = `${bus.origin || ""}-${bus.destination || ""}`.toLowerCase();
  const durations = [
    [/ongole-hyderabad/, 6, 30],
    [/vijayawada-bengaluru/, 10, 0],
    [/chennai-tirupati/, 3, 30],
    [/visakhapatnam-hyderabad/, 11, 30],
    [/tirupati-bengaluru/, 6, 0],
    [/hyderabad-chennai/, 10, 0],
    [/chennai-kochi/, 8, 0],
  ];
  const match = durations.find(([pattern]) => pattern.test(route));
  const [, hours, minutes] = match || [null, 6, 30];
  return { hours, minutes };
}

export function getTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
}

export function getArrivalTime(departure, duration) {
  const date = new Date(departure);
  if (Number.isNaN(date.getTime())) return "—";
  date.setHours(date.getHours() + duration.hours, date.getMinutes() + duration.minutes);
  return getTime(date);
}

export function getTravelDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

export function seatLabel(seatIndex) {
  let row = Math.floor(seatIndex / 4) + 1;
  let rowLabel = "";
  while (row > 0) {
    const remainder = (row - 1) % 26;
    rowLabel = String.fromCharCode(65 + remainder) + rowLabel;
    row = Math.floor((row - 1) / 26);
  }
  return `${rowLabel}${(seatIndex % 4) + 1}`;
}
