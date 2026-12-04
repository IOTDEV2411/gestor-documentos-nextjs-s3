// Errores de la aplicación con su código HTTP. Los servicios lanzan estos errores y la capa HTTP
// (lib/http.ts) los convierte en respuestas JSON `{ error, details? }` con el código adecuado.
// Cualquier otro error se considera inesperado y se responde con un 500 genérico (y se registra).

export class AppError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: Record<string, string[]>,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: Record<string, string[]>) {
    super(400, message, details);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Documento no encontrado") {
    super(404, message);
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(409, message);
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(message: string) {
    super(413, message);
  }
}

export class UnsupportedMediaTypeError extends AppError {
  constructor(message: string) {
    super(415, message);
  }
}

// El almacenamiento S3 falló o no está disponible.
export class StorageError extends AppError {
  constructor(message = "El almacenamiento de ficheros no está disponible. Inténtalo de nuevo.") {
    super(502, message);
  }
}
