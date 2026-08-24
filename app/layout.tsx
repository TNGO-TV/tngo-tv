import type {Metadata,Viewport} from "next";import "./globals.css";
export const metadata:Metadata={title:"TNGO TV — Independent 2A Media",description:"Independent testing, original programming and verified 2A creators—judged by the work, never the ad spend.",manifest:"/manifest.webmanifest",icons:{icon:"/favicon.svg"}};
export const viewport:Viewport={themeColor:"#0b0c0d",colorScheme:"dark"};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
