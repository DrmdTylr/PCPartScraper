import { amazonDe, amazonUk } from './amazon.ts'
import { alternate } from './alternate.ts'
import { aquatuning } from './aquatuning.ts'
import { awdIt } from './awd-it.ts'
import { caseking } from './caseking.ts'
import { currysIe, currysUk } from './currys.ts'
import { laptopsDirect } from './laptops-direct.ts'
import { mindfactory } from './mindfactory.ts'
import { neweggUk } from './newegg.ts'
import { overclockers } from './overclockers.ts'
import { paradigit } from './paradigit.ts'
import { scan } from './scan.ts'
import type { Shop } from '../shared/types.ts'

export const shops: Shop[] = [
  overclockers, scan, awdIt, alternate, aquatuning, paradigit, laptopsDirect, amazonUk, amazonDe,
  caseking, mindfactory, currysIe, currysUk, neweggUk,
]

/** The shops the scraper reads itself; the rest come in through the browser extension. */
export const scraped = shops.filter((s) => !s.capture)
/** The shops whose listings go on the site: all but those held for the owner's check. */
export const onSite = shops.filter((s) => !s.held)
