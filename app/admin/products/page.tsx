import CommercePage from './CommerceProductsPage'
import LegacyPage from './LegacyProductsPage'
export const dynamic = 'force-dynamic'
export default function Page() { return process.env.COMMERCE_V2_ENABLED === 'true' ? <CommercePage /> : <LegacyPage /> }
