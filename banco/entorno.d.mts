/** Los tipos de `entorno.mjs`, para que las pruebas lo importen sin `any`. */

export const URL_BANCO_POR_DEFECTO: string;
export const MODELO_BANCO_POR_DEFECTO: string;

export interface ConfiguracionDelBanco {
  modelo: string;
  baseURL: string;
}

export interface ResultadoPreflightDelBanco {
  ok: boolean;
  error?: string;
  aviso?: string;
}

export interface OpcionesDePreflight {
  apiKey: string;
  baseURL: string;
  modelo: string;
  comprobar?: (opciones: {
    apiKey: string;
    baseURL: string;
    modelo: string;
  }) => Promise<boolean | null>;
  env?: Record<string, string | undefined>;
}

export function configuracionDelBanco(
  env?: Record<string, string | undefined>,
): ConfiguracionDelBanco;

export function claveDelBanco(
  env?: Record<string, string | undefined>,
): string | null;

export function distAlDia(carpetaSrc?: string, carpetaDist?: string): string | null;

export function comprobarModeloDelBanco(
  opciones: OpcionesDePreflight,
): Promise<ResultadoPreflightDelBanco>;
