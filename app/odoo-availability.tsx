'use client';
import {createContext,useContext} from 'react';
const OdooAvailability=createContext(false);
export function OdooAvailabilityProvider({enabled,children}:{enabled:boolean;children:React.ReactNode}){return <OdooAvailability.Provider value={enabled}>{children}</OdooAvailability.Provider>;}
export function useOdooEnabled(){return useContext(OdooAvailability);}
