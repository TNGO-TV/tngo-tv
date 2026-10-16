import { AgeGateBoundary } from "../age-gate";
import { BrandsHeader } from "./brands-header";
import { BrandsFooter } from "./brands-footer";
import "./brands-baseline.css";
export const dynamic = "force-dynamic";
export default function BrandsLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <><AgeGateBoundary /><BrandsHeader />{children}<BrandsFooter /></>; }
