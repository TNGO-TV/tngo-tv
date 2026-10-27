import { createContext } from "react";
/** Frontend activity gate only; every API still authenticates and authorizes server-side. */
export const NativeAccess = createContext(true);
