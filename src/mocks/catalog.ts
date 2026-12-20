import type { Venue } from '@/lib/api/client'
export const examples = [
  ['The Turf Club', 'Whitefield, Bengaluru', 'Football'],
  ['Smash Court Arena', 'Indiranagar, Bengaluru', 'Badminton'],
  ['Ace Tennis Centre', 'Koramangala, Bengaluru', 'Tennis'],
  ['Baseline Sports', 'Baner, Pune', 'Basketball'],
  ['Eastside Racquets', 'Kalyani Nagar, Pune', 'Tennis'],
  ['Seven Football', 'Bandra, Mumbai', 'Football'],
  ['Rally Point', 'Powai, Mumbai', 'Badminton'],
  ['Full Court', 'Jayanagar, Bengaluru', 'Basketball'],
]
export const catalog: Venue[] = examples.map(([name, address, sport], i) => ({
  id: i + 1,
  owner_id: i < 3 ? 2 : 10,
  name,
  address,
  timezone: 'Asia/Kolkata',
  created_at: new Date(Date.UTC(2026, 1, 20 - i)).toISOString(),
  courts: [1, 2, 3].map((n) => ({
    id: i * 3 + n,
    venue_id: i + 1,
    name: (sport === 'Football' ? 'Turf ' : 'Court ') + n,
    sport,
    slot_minutes: 60,
    opens_at: '06:00:00',
    closes_at: '23:00:00',
  })),
}))
