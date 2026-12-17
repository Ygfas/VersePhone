import { cookies } from "next/headers"
import { verifyAuthToken } from "@/lib/auth-token"
import ProductDetailContent from "./ProductDetailContent"

export default async function ProductDetailPage() {
    const cookieStore = await cookies()
    const user = verifyAuthToken(cookieStore.get("user_session")?.value)

    // Melempar data session aman dari Server Component ke Client Component
    return <ProductDetailContent user={user} />
}