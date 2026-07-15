import type { Metadata } from "next";
import "./globals.css";
export const metadata:Metadata={title:"CipherShare — zero-knowledge sharing",description:"Share encrypted files and text with keys that never reach the server",robots:{index:false,follow:false}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
