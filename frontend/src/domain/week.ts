// Datas em 'AAAA-MM-DD' no fuso do navegador.
const pad = (n: number) => String(n).padStart(2, '0')

const parse = (date: string) => new Date(`${date}T12:00:00`)

export function toDateString(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export const todayString = () => toDateString(new Date())

export function addDays(date: string, days: number): string {
  const next = parse(date)
  next.setDate(next.getDate() + days)
  return toDateString(next)
}
