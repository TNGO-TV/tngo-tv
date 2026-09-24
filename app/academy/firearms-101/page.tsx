import type { Metadata } from "next";
import AcademyPage from "../page";
export const metadata: Metadata = {title:"Firearms 101 | TNGo Academy",description:"Safe Storage, Responsible Ownership and Critical Gun Care."};
export default function Firearms101Page(){return <AcademyPage searchParams={Promise.resolve({subject:"firearms-101"})}/>;}
