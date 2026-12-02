// Stands in for the functions' HTTP server so one local process can host every function.
export function serve(handler: (req: Request) => Response | Promise<Response>) {
  (globalThis as any).__registerFunction(handler);
}
