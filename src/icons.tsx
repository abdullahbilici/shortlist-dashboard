import {
  Armchair,
  Baby,
  Bath,
  BedDouble,
  Circle,
  CircleCheck,
  CircleDot,
  CircleX,
  CookingPot,
  DoorOpen,
  Heart,
  House,
  LampDesk,
  Laptop,
  Package,
  PackageCheck,
  Shirt,
  Sofa,
  Sprout,
  Tv,
  UtensilsCrossed,
  WashingMachine,
  type LucideIcon,
} from 'lucide-react'
import type { ItemStatus, NeedStatus } from './api'

export const ROOM_ICONS: Record<string, LucideIcon> = {
  house: House,
  sofa: Sofa,
  'cooking-pot': CookingPot,
  utensils: UtensilsCrossed,
  bed: BedDouble,
  bath: Bath,
  door: DoorOpen,
  desk: LampDesk,
  laundry: WashingMachine,
  plant: Sprout,
  armchair: Armchair,
  tv: Tv,
  laptop: Laptop,
  shirt: Shirt,
  baby: Baby,
  package: Package,
}

export function RoomIcon({ name, size = 20, strokeWidth = 1.75 }: { name: string; size?: number; strokeWidth?: number }) {
  const Icon = ROOM_ICONS[name] ?? Package
  return <Icon size={size} strokeWidth={strokeWidth} aria-hidden />
}

export const NEED_STATUS: Record<NeedStatus, { label: string; icon: LucideIcon }> = {
  open: { label: 'Bakılıyor', icon: Circle },
  decided: { label: 'Seçildi', icon: CircleDot },
  done: { label: 'Alındı', icon: CircleCheck },
}

export const NEED_STATUS_ORDER: NeedStatus[] = ['open', 'decided', 'done']

export const ITEM_STATUS: Record<ItemStatus, { label: string; icon: LucideIcon }> = {
  candidate: { label: 'Aday', icon: Circle },
  favorite: { label: 'Favori', icon: Heart },
  chosen: { label: 'Seçildi', icon: CircleCheck },
  bought: { label: 'Alındı', icon: PackageCheck },
  rejected: { label: 'Elendi', icon: CircleX },
}

export const ITEM_STATUS_ORDER: ItemStatus[] = ['candidate', 'favorite', 'chosen', 'bought', 'rejected']
