import { createContext } from 'react'

// What is printed on the record's label. A wallet with a .skr name carries it,
// and a Seeker Genesis Token holder's record is a Genesis pressing.
export const Pressing = createContext<{ name?: string; genesis: boolean }>({ genesis: false })
