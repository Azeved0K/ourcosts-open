import type { Filter } from '../domain/lib'

export type MascotKind = 'blue' | 'pink'
export type MascotMood = 'idle' | 'thinking' | 'happy'

const KIND_FILE: Record<MascotKind, string> = { blue: 'azul', pink: 'rosa' }
const MOOD_FILE: Record<MascotMood, string> = { idle: 'parado', thinking: 'pensando', happy: 'feliz' }
const MOODS = Object.keys(MOOD_FILE) as MascotMood[]

interface MascotProps {
  kind: MascotKind
  mood?: MascotMood
  size?: number
}

/** Mascote em pixel art do assistente: azul (p1) ou rosa (p2). As três poses ficam carregadas e só a do humor atual aparece. */
export function Mascot({ kind, mood = 'idle', size = 96 }: MascotProps) {
  return (
    <span className={`mascot ${kind} ${mood}`} style={{ width: size, height: size }}>
      <span className="mascot-move">
        {MOODS.map((name) => (
          <img
            key={name}
            className={name === mood ? 'on' : ''}
            src={`/mascotes/${KIND_FILE[kind]}-${MOOD_FILE[name]}.png`}
            alt=""
            draggable={false}
          />
        ))}
      </span>
    </span>
  )
}

interface MascotStageProps {
  filter: Filter
  mood: MascotMood
}

/** p1 aparece azul e p2 rosa; no casal, os dois lado a lado. */
export function MascotStage({ filter, mood }: MascotStageProps) {
  const kinds: MascotKind[] = filter === 'all' ? ['blue', 'pink'] : [filter === 'p2' ? 'pink' : 'blue']
  return (
    <div className="mascot-stage">
      {kinds.map((kind) => (
        <Mascot key={kind} kind={kind} mood={mood} />
      ))}
    </div>
  )
}
