import { lazy, Suspense, type ComponentType } from "react";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function dynamic<P extends object>(loader:()=>Promise<{default:ComponentType<P>}>){const C=lazy(loader);return (props:P)=><Suspense fallback={null}><C {...(props as any)}/></Suspense>}
