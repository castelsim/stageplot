import { storieCasuali } from "./mcp-modifica-casuale.ts";
Deno.test("PM16 casuale, parte 1 di 4: nessuna doppia applicazione senza domanda", () => storieCasuali(20261228, 1000));
