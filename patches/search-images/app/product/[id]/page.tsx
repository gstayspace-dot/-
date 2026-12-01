import { productSearchMetadata } from '@/lib/search-product-metadata'
import CommercePage from './CommerceProductPage'
import LegacyPage from './LegacyProductPage'
export const dynamic = 'force-dynamic'
export default function Page(props: { params: { id: string } }) { return process.env.COMMERCE_V2_ENABLED === 'true' ? <CommercePage {...props} /> : <LegacyPage {...props} /> }

export async function generateMetadata({params}:{params:{id:string}}) { return productSearchMetadata(params.id) }
