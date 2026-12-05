import CommercePage from './CommerceOrdersPage'
import LegacyPage from './LegacyOrdersPage'
export const dynamic = 'force-dynamic'
export default function Page() { return process.env.COMMERCE_V2_ENABLED === 'true' ? <CommercePage /> : <LegacyPage /> }
