import { amazonDe, amazonUk } from './amazon.ts'
import { alternate } from './alternate.ts'
import { aquatuning } from './aquatuning.ts'
import { awdIt } from './awd-it.ts'
import { laptopsDirect } from './laptops-direct.ts'
import { overclockers } from './overclockers.ts'
import { paradigit } from './paradigit.ts'
import { scan } from './scan.ts'
import type { Shop } from '../shared/types.ts'

export const shops: Shop[] = [overclockers, scan, awdIt, alternate, aquatuning, paradigit, laptopsDirect, amazonUk, amazonDe]

/** The shops the scraper reads itself; the rest come in through the browser extension. */
export const scraped = shops.filter((s) => !s.capture)
