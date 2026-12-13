/** Erro da IA em português (arquivo pequeno: pode ser usado sem carregar a biblioteca do provedor). */
export class ErroIA extends Error {
  constructor(message: string, public status?: number, public cancelado = false) {
    super(message);
  }
}
