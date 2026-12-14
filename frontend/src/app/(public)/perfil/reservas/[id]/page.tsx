import { ReservationDetail } from "@/components/customer/Reservations";
export default async function DetalleReserva({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ReservationDetail id={id} />;
}
