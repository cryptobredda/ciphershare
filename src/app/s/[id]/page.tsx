import Link from "next/link";
import Receive from "@/components/Receive";
export default async function SharePage({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <><header><Link className="brand" href="/"><span>◈</span> CipherShare</Link><span className="secureBadge">Encrypted connection</span></header><main><Receive id={id}/></main></>; }
