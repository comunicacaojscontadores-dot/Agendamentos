import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { listAdminBookings, adminCancelBooking } from "@/lib/booking.functions";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { Ban, Building2, Calendar, Car, CalendarClock, CalendarDays, CheckCircle2, Clock, Mail, Search, Users } from "lucide-react";
import { formatDateBR, formatTime, formatTimeRange, isVehicle, numberLabel } from "@/lib/booking-utils";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";

export const Route = createFileRoute("/admin/")({ component: AdminBookings });

type Tone = "upcoming" | "past" | "cancelled";

// Quantos registros do histórico aparecem por vez ("Ver mais" soma outro lote).
const HISTORY_PAGE = 20;

function startOfDay(d: Date) {
  const r = new Date(d); r.setHours(0, 0, 0, 0);
  return r;
}

function addDays(d: Date, n: number) {
  const r = new Date(d); r.setDate(r.getDate() + n);
  return r;
}

function dayTitle(day: Date) {
  const today = startOfDay(new Date());
  const name = formatDateBR(day);
  if (+day === +today) return `Hoje · ${name}`;
  if (+day === +addDays(today, 1)) return `Amanhã · ${name}`;
  return name;
}

function AdminBookings() {
  const fetchBookings = useServerFn(listAdminBookings);
  const cancelBooking = useServerFn(adminCancelBooking);
  const [items, setItems] = useState<any[] | null>(null);
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<Tone>("upcoming");
  const [roomId, setRoomId] = useState<string | null>(null); // null = todas
  const [visible, setVisible] = useState(HISTORY_PAGE);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const reload = () => {
    fetchBookings({ data: undefined as any })
      .then((r) => setItems(r.bookings))
      .catch(() => setItems([]));
  };

  useEffect(reload, [fetchBookings]);
  useEffect(() => setVisible(HISTORY_PAGE), [tab, roomId, q]);

  const handleCancel = async (id: string) => {
    setCancellingId(id);
    try {
      const res = await cancelBooking({ data: { id } });
      if (res.ok) {
        toast.success("Agendamento cancelado");
        // Mantém o registro na tela, apenas marcado como cancelado.
        setItems((prev) => (prev ?? []).map((b) =>
          b.id === id
            ? { ...b, status: "cancelled", cancelled_at: new Date().toISOString(), cancelled_by: res.cancelledBy }
            : b
        ));
      } else {
        toast.error(res.error || "Não foi possível cancelar");
      }
    } catch (e: any) {
      toast.error(e?.message || "Erro ao cancelar");
    } finally {
      setCancellingId(null);
    }
  };

  // Salas que aparecem no filtro, na ordem natural do número (1, 2, 10…).
  const rooms = [...new Map((items ?? []).filter((b) => b.rooms).map((b) => [b.room_id as string, b.rooms])).entries()]
    .sort(([, a], [, b]) => (a.room_number ?? "").localeCompare(b.room_number ?? "", "pt-BR", { numeric: true }));

  const filtered = (items ?? []).filter((b) => {
    if (roomId && b.room_id !== roomId) return false;
    if (!q) return true;
    const s = q.toLowerCase();
    return b.user_name?.toLowerCase().includes(s)
      || b.user_email?.toLowerCase().includes(s)
      || b.rooms?.name?.toLowerCase().includes(s)
      || b.rooms?.room_number?.toLowerCase().includes(s);
  });

  // Uma reserva só vira "realizada" quando termina; até lá fica em Próximos.
  const now = new Date();
  const upcoming = filtered
    .filter(b => b.status === "active" && new Date(b.ends_at) > now)
    .sort((a, b) => +new Date(a.starts_at) - +new Date(b.starts_at));
  const past = filtered.filter(b => b.status === "active" && new Date(b.ends_at) <= now);
  const cancelled = filtered.filter(b => b.status === "cancelled");

  const current = tab === "upcoming" ? upcoming : tab === "past" ? past : cancelled;
  const shown = tab === "upcoming" ? current : current.slice(0, visible);

  return (
    <div className="p-6 sm:p-8 max-w-5xl mx-auto">
      <AdminPageHeader icon={CalendarDays} title="Agendamentos" subtitle="Visualize e gerencie todas as reservas das salas." />

      {/* Busca */}
      <div className="relative mb-5">
        <Search className="size-4 absolute left-3 top-3 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome, sala, e-mail…" className="pl-9 h-11 bg-surface shadow-soft" />
      </div>

      {/* Cartões de resumo: funcionam como abas */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <StatCard icon={CalendarClock} label="Próximos" value={upcoming.length} tone="upcoming" active={tab === "upcoming"} onClick={() => setTab("upcoming")} />
        <StatCard icon={CheckCircle2} label="Realizados" value={past.length} tone="past" active={tab === "past"} onClick={() => setTab("past")} />
        <StatCard icon={Ban} label="Cancelados" value={cancelled.length} tone="cancelled" active={tab === "cancelled"} onClick={() => setTab("cancelled")} />
      </div>

      {/* Filtro por sala */}
      {rooms.length > 1 && (
        <div className="flex flex-wrap gap-2 mb-8">
          <RoomChip active={roomId === null} onClick={() => setRoomId(null)}>Todas</RoomChip>
          {rooms.map(([id, r]) => (
            <RoomChip key={id} active={roomId === id} onClick={() => setRoomId(id)}>
              {isVehicle(r) && <Car className="size-3.5" />}{r.name ?? numberLabel(r)}
            </RoomChip>
          ))}
        </div>
      )}

      {items === null ? (
        <div className="text-center py-16 text-muted-foreground">Carregando…</div>
      ) : (
        <>
          <DayList tone={tab} bookings={shown} onCancel={handleCancel} cancellingId={cancellingId} />
          {shown.length < current.length && (
            <div className="text-center mt-6">
              <Button variant="outline" onClick={() => setVisible((v) => v + HISTORY_PAGE)}>
                Ver mais ({current.length - shown.length} restantes)
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function RoomChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition ${active ? "border-secondary bg-secondary text-secondary-foreground" : "border-border bg-surface hover:border-secondary/40"}`}
    >
      {children}
    </button>
  );
}

function StatCard({ icon: Icon, label, value, tone, active, onClick }: { icon: any; label: string; value: number; tone: Tone; active: boolean; onClick: () => void }) {
  const badge =
    tone === "upcoming" ? "bg-primary-soft text-primary"
    : tone === "cancelled" ? "bg-destructive/10 text-destructive"
    : "bg-muted text-muted-foreground";
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className="text-left rounded-xl">
    <Card className={`p-4 bg-surface shadow-soft hover:shadow-card transition flex items-center gap-3 ${active ? "border-secondary ring-1 ring-secondary" : ""}`}>
      <div className={`size-10 rounded-lg grid place-items-center shrink-0 ${badge}`}>
        <Icon className="size-5" />
      </div>
      <div className="min-w-0">
        <div className="font-display text-2xl font-bold leading-none">{value}</div>
        <div className="text-xs text-muted-foreground mt-1 truncate">{label}</div>
      </div>
    </Card>
    </button>
  );
}

interface DayListProps {
  tone: Tone;
  bookings: any[];
  onCancel: (id: string) => void;
  cancellingId: string | null;
}

function DayList({ tone, bookings, onCancel, cancellingId }: DayListProps) {
  if (!bookings.length) return (
    <Card className="p-8 text-center text-muted-foreground text-sm bg-surface shadow-soft">Nada por aqui.</Card>
  );

  // Agrupa por dia. Em Próximos, uma reserva de vários dias aparece em cada dia
  // que ocupa (de hoje em diante), para mostrar que o item está reservado.
  const today = startOfDay(new Date());
  const byDay = new Map<number, any[]>();
  for (const b of bookings) {
    const first = startOfDay(new Date(b.starts_at));
    const last = tone === "upcoming" ? startOfDay(new Date(b.ends_at)) : first;
    for (let d = tone === "upcoming" && first < today ? today : first; d <= last; d = addDays(d, 1)) {
      byDay.set(+d, [...(byDay.get(+d) ?? []), b]);
    }
  }
  // Próximos: do mais perto ao mais longe. Histórico: do mais recente ao mais antigo.
  const days = [...byDay.entries()].sort(([a], [b]) => (tone === "upcoming" ? a - b : b - a));

  return (
    <div className="space-y-8">
      {days.map(([day, list]) => (
        <div key={day}>
          <div className="flex items-center gap-2 mb-3 pb-2.5 border-b border-border">
            <Calendar className="size-4 text-primary" />
            <h2 className="font-display font-bold first-letter:uppercase">{dayTitle(new Date(day))}</h2>
            <span className="ml-auto text-xs text-muted-foreground bg-muted rounded-full px-2.5 py-0.5">
              {list.length} {list.length === 1 ? "reserva" : "reservas"}
            </span>
          </div>
          <div className="grid gap-3">
            {list.map((b) => (
              <BookingCard key={b.id} b={b} day={new Date(day)} tone={tone} onCancel={onCancel} cancellingId={cancellingId} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function BookingCard({ b, day, tone, onCancel, cancellingId }: { b: any; day: Date; tone: Tone; onCancel: (id: string) => void; cancellingId: string | null }) {
  const accent =
    tone === "upcoming" ? "border-l-primary"
    : tone === "cancelled" ? "border-l-destructive"
    : "border-l-border";
  const dim = tone === "past" ? "opacity-75" : "";
  const isCancelled = b.status === "cancelled";
  const start = new Date(b.starts_at);
  const end = new Date(b.ends_at);
  const ongoing = tone === "upcoming" && start <= new Date();
  // Dia seguinte de uma reserva de vários dias: mostra quando ela começou.
  const continued = +startOfDay(start) !== +day;

  return (
    <Card className={`p-5 bg-surface border-l-4 ${accent} ${dim} shadow-soft hover:shadow-card transition-shadow`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-display font-bold flex items-center gap-1.5">
              <Clock className="size-4 text-primary" />
              {continued && `Desde ${start.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}, `}{formatTimeRange(start, end)}
            </span>
            <span className="text-sm font-medium flex items-center gap-1.5">
              {isVehicle(b.rooms) ? <Car className="size-3.5 text-muted-foreground" /> : <Building2 className="size-3.5 text-muted-foreground" />}
              {b.rooms?.name ?? numberLabel(b.rooms)}
            </span>
            {ongoing && <Badge className="bg-success/15 text-success border-0">Em andamento</Badge>}
            {isCancelled && <Badge variant="destructive">Cancelado</Badge>}
          </div>
        </div>
        {!isCancelled && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive hover:bg-destructive/10"
                disabled={cancellingId === b.id}
              >
                <Ban className="size-4 mr-1.5" />
                Cancelar
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Cancelar este agendamento?</AlertDialogTitle>
                <AlertDialogDescription>
                  O horário voltará a ficar disponível e o registro ficará marcado como
                  cancelado por você. Esta ação não apaga o agendamento — ele continua no histórico.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Voltar</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => onCancel(b.id)}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  Cancelar agendamento
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
      <div className="mt-3 pt-3 border-t border-border text-sm space-y-1">
        <div className="flex items-center gap-2 flex-wrap"><span className="font-medium">{b.user_name}</span><span className="text-muted-foreground flex items-center gap-1"><Mail className="size-3" />{b.user_email}</span></div>
        {b.guest_emails?.length > 0 && (
          <div className="text-muted-foreground flex items-start gap-1.5"><Users className="size-3.5 mt-0.5" /><span>{b.guest_emails.join(", ")}</span></div>
        )}
        {b.notes && <div className="text-muted-foreground italic mt-2 whitespace-pre-wrap">"{b.notes}"</div>}
        {isCancelled && (b.cancelled_by || b.cancelled_at) && (
          <div className="text-xs text-destructive/80 flex items-center gap-1.5 mt-2 pt-2 border-t border-border">
            <Ban className="size-3" />
            Cancelado{b.cancelled_by ? ` por ${b.cancelled_by}` : ""}{b.cancelled_at ? ` em ${formatDateBR(new Date(b.cancelled_at))} às ${formatTime(new Date(b.cancelled_at))}` : ""}
          </div>
        )}
      </div>
    </Card>
  );
}
