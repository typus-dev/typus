/**
 * Interface for authentication methods
 * Defines common contract for all authentication methods
 */
export interface AuthRequest {
  email?: string;
  password?: string;
  token?: string;
  tempToken?: string;
  type?: string;
  [key: string]: any;
}

export interface AuthResponse {
  requiresTwoFactor?: boolean;
  requiresEmailVerification?: boolean;
  user?: any;
  // `| null` because that is what these methods actually answer when a step is deliberately not
  // finished: two-factor pending returns user: null, accessToken: null, and the callers read it as
  // "not issued". Absent and null both occur and both mean something here.
  accessToken?: string | null;
  refreshToken?: string | null;
  tempToken?: string;
  method?: string;
  message?: string;
  [key: string]: any;
}

export interface IAuthMethod {
  /**
   * Check if method can handle the request
   */
  canHandle(request: AuthRequest): boolean;
  
  /**
   * Initiate authentication process
   */
  initiate(request: AuthRequest): Promise<AuthResponse>;
  
  /**
   * Verify authentication
   */
  verify(request: AuthRequest): Promise<AuthResponse>;
  
  /**
   * Setup authentication method for user
   */
  setup(userId: number, options?: any): Promise<AuthResponse>;
  
  /**
   * Enable authentication method for user
   */
  enable?(userId: number, token: string, type?: string): Promise<AuthResponse>;
  
  /**
   * Disable authentication method for user
   */
  disable(userId: number): Promise<AuthResponse>;
}
