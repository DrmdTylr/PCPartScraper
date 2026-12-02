import { amazonDe, amazonUk } from './amazon.ts'
import { alternate } from './alternate.ts'
import { overclockers } from './overclockers.ts'
import { paradigit } from './paradigit.ts'
import type { Shop } from '../shared/types.ts'

export const shops: Shop[] = [overclockers, alternate, paradigit, amazonUk, amazonDe]
