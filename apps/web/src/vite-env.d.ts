/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  /** "false" talks to the real server; anything else serves fixtures (default until the endpoints exist). */
  readonly VITE_MOCK_API?: string;
}
