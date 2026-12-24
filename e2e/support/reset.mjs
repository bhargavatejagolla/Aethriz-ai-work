/** Every run starts from the seed data; bookings made by an earlier run would otherwise use up the slots. */
export default async function reset() {
  await fetch("http://127.0.0.1:54321/__reset", { method: "POST" });
}
