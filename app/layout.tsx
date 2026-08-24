import type {Metadata,Viewport} from "next";import "./globals.css";
export const metadata:Metadata={title:"TNGO TV — The Firearms Industry Network",description:"Original firearms programming, Firearms 101 safety education, verified creators, ranges and manufacturer channels—built for responsible adults.",manifest:"/manifest.webmanifest",icons:{icon:"/favicon.svg"}};
export const viewport:Viewport={themeColor:"#0b0c0d",colorScheme:"dark"};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
