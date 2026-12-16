// Erros que a camada http traduz em status. A mensagem vai para quem chamou: nunca leva detalhe técnico nem dado do banco.

export class AppError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'AppError'
  }
}

export const invalid = (message = 'Dados inválidos.') => new AppError(400, message)
export const unavailable = (message: string) => new AppError(503, message)
