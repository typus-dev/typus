import { BaseModule } from '../../core/base/BaseModule.js';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { AuthController } from './controllers/AuthController';
import { AuthService } from './services/AuthService';
import { Module } from '../../core/decorators/component.js';
import multer from 'multer';
import { BadRequestError } from '../../core/base/BaseError.js';
import prisma from '../../core/database/prisma.js';
import { container } from 'tsyringe'; // Keep container for specific registrations

// Import new services
import { PasswordAuth } from './services/methods/PasswordAuth.js';
import { TwoFactorAuth } from './services/methods/TwoFactorAuth.js';
import { AuthMethodFactory } from './services/methods/AuthMethodFactory.js';
import { AuthMethodService } from './services/AuthMethodService';
import { SessionManagementService } from './services/SessionManagementService';


// The account a request is about, as a key to count by. WHY the database is asked: it compares addresses without
// case, accents and invisible characters, so a key made of the letters alone gave a new counter to every way of
// writing one address.
const accountKey = async (body: any): Promise<string> => {
  if (!body?.email) return body?.userId ? `id:${Number(body.userId)}` : '';
  const email = String(body.email);
  const user = await prisma.authUser.findUnique({ where: { email }, select: { id: true } });
  return user ? `id:${user.id}` : email.normalize('NFKD').replace(/[^\x21-\x7e]/g, '').toLowerCase();
};

// WHY: /verify/send mints a verification link token or a login code and mails it. It takes no auth,
// so without a ceiling anyone can pump codes at any address: mailbox spam in the victim's name, a
// brute-force surface on the 6-digit code, and provider cost on us. Keyed by address first (the
// thing being attacked) and falling back to IP for malformed calls.
const verifySendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: { error: { message: 'Too many verification requests. Try again in a little while.', code: 'RATE_LIMITED', status: 429 } },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { trustProxy: false },
  keyGenerator: async (req) => `verify-send:${(await accountKey((req as any).body)) || req.ip}`,
});

// WHY: a stranger once sent 92 passwords for one account in a minute and was never
// refused: /login had only the general limit of 500 requests per address, and he changed addresses.
// So the count is kept per account, and only failures count: signing in often costs nothing.
const failuresLimiter = (name: string, who: (body: any) => any = b => b) => rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  // A request that names nobody is refused further on.
  skip: async (req) => !(await accountKey(who(req.body || {}))),
  keyGenerator: async (req) => `${name}:${await accountKey(who(req.body || {}))}`,
  message: { error: { message: 'Too many failed attempts. Try again in 15 minutes.', code: 'RATE_LIMITED', status: 429 } },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { trustProxy: false },
});
const loginLimiter = failuresLimiter('login', b => ({ email: b.email }));
// A six-digit code can be guessed as well. Every way to name the account is counted.
const codeLimiters = [
  failuresLimiter('code'),
  failuresLimiter('code-temp', b => ({ userId: (jwt.decode(String(b.tempToken || '')) as any)?.id })),
];

@Module({ path: 'auth' })
export class AuthModule extends BaseModule<AuthController, AuthService> { // Add generic types

    constructor() {
        const basePath = 'auth';
        // Pass classes directly to super
        super(basePath, AuthController, AuthService);

        // Register auth method implementations
        container.register(PasswordAuth, { useClass: PasswordAuth });
        container.register(TwoFactorAuth, { useClass: TwoFactorAuth });
        container.register(AuthMethodFactory, { useClass: AuthMethodFactory });
        container.register(AuthMethodService, { useClass: AuthMethodService });
        container.register(SessionManagementService, { useClass: SessionManagementService });
    }

    /**
     * Initialize module
     */
    protected initialize(): void {
        this.logger.info(`[${this.moduleName}] module initialized`);
    }

    /**
     * Initialize module routes
     */    
    protected initializeRoutes(): void {
        this.logger.info(`[${this.moduleName}] routes initializing...`);

        // Registration and authentication
        this.router.post('/signup', [this.publicRoute()], this.controller.signUp.bind(this.controller));
        this.router.post('/login', [this.publicRoute(), loginLimiter], this.controller.login.bind(this.controller));
        this.router.post('/logout', [this.auth()], this.controller.logout.bind(this.controller));
        this.router.post('/refresh-token', [this.publicRoute()], this.controller.refreshToken.bind(this.controller));

        // System token exchange (no auth required - validates systemToken internally)
        this.router.post('/system-token', [this.publicRoute()], this.controller.exchangeSystemToken.bind(this.controller));

        // Verification
        this.router.post('/verify/send', [this.publicRoute(), verifySendLimiter], this.controller.sendVerification.bind(this.controller));
        this.router.post('/verify/confirm', [this.publicRoute(), ...codeLimiters], this.controller.confirmVerification.bind(this.controller));
        this.router.post('/verify/token', [this.publicRoute()], this.controller.verifyTokenLink.bind(this.controller));

        // Password management
        this.router.post('/password/reset-request', [this.publicRoute()], this.controller.resetPasswordRequest.bind(this.controller));
        this.router.post('/password/reset', [this.publicRoute()], this.controller.resetPassword.bind(this.controller));
        this.router.post('/password/update', [this.auth()], this.controller.updatePassword.bind(this.controller));

        // 2FA
        this.router.post('/2fa/setup', [this.auth()], this.controller.setup2FA.bind(this.controller));
        this.router.post('/2fa/enable', [this.auth()], this.controller.enable2FA.bind(this.controller));
        this.router.post('/2fa/disable', [this.auth()], this.controller.disable2FA.bind(this.controller));
        this.router.post('/2fa/verify', [this.publicRoute(), ...codeLimiters], this.controller.verify2FA.bind(this.controller));

        // Profile
        this.router.get('/profile', [this.auth()], this.controller.getProfile.bind(this.controller));
        this.router.post('/profile', [this.auth()], this.controller.updateProfile.bind(this.controller));

        // Login History

        this.router.get('/login-history', [this.auth()], this.controller.getLoginHistory.bind(this.controller));

        // Avatar
        // Create a dedicated multer instance for avatar upload here
        const avatarStorage = multer.memoryStorage();
        const avatarMulter = multer({
            storage: avatarStorage,
            limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
            fileFilter: (req, file, cb) => {
                if (!file.mimetype.match(/^image\/(jpeg|png|gif|webp)$/)) {
                    // Pass error to callback
                    return cb(new BadRequestError('Only image files (jpeg, png, gif, webp) are allowed'));
                }
                // Accept file
                cb(null, true);
            }
        });
        // Use the dedicated multer middleware instance
        this.router.post('/avatar', [this.auth(), avatarMulter.single('avatar')], this.controller.uploadAvatar.bind(this.controller)); // Bind controller method

        // OAuth
        this.router.post('/google/login', [this.publicRoute()], this.controller.googleLogin.bind(this.controller));
        

        // Session Management
        this.router.get('/sessions', [this.auth()], this.controller.getActiveSessions.bind(this.controller));
        this.router.delete('/sessions/:sessionId', [this.auth()], this.controller.terminateSession.bind(this.controller));
        this.router.delete('/sessions/user/:userId', [this.auth()], this.controller.terminateUserSessions.bind(this.controller));
        this.router.delete('/sessions/all', [this.auth()], this.controller.terminateAllSessions.bind(this.controller));

        this.logger.info(`[${this.moduleName}] routes initialized`);
    }
}
