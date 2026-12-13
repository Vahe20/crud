export class DuplicateEmailError extends Error {}
export class UserNotFoundError extends Error {}

export class ProtectedAdministratorError extends Error {
  constructor(operation: 'modified' | 'deleted') {
    super(`Administrator accounts cannot be ${operation}`);
  }
}
