/** Carga un módulo que va aparte (p. ej. el generador de PDF) y, si falla porque la página quedó
 *  abierta desde antes de un despliegue (el archivo viejo ya no existe en el servidor), recarga la
 *  página una sola vez para tomar la versión nueva. Si vuelve a fallar, deja ver el error. */
const CLAVE = "recargado-por-modulo-viejo";

const MODULO_VIEJO = /dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;

export async function importarConRecarga<T>(cargar: () => Promise<T>): Promise<T> {
  try {
    const modulo = await cargar();
    sessionStorage.removeItem(CLAVE);
    return modulo;
  } catch (err) {
    if (MODULO_VIEJO.test(String(err)) && !sessionStorage.getItem(CLAVE)) {
      sessionStorage.setItem(CLAVE, "1");
      location.reload();
      return new Promise<T>(() => {}); // la página se está recargando
    }
    throw err;
  }
}
