import { inject } from 'tsyringe';
import { BaseService } from '../../../core/base/BaseService.js';
import { Service } from '../../../core/decorators/component.js';
import { Request } from 'express';
import { EmailService } from '../../email/services/EmailService.js';
import { AuthService } from './AuthService';
import { TwoFactorAuth } from './methods/TwoFactorAuth.js';
import { AuthHelperService } from './AuthHelperService.js';
import crypto from 'crypto';
import { BadRequestError, NotFoundError, UnauthorizedError } from '../../../core/base/BaseError.js';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { TWO_FACTOR_METHODS } from '../constants.js'

// Define verification types
export type VerificationType = 'registration' | 'password-reset' | '2fa' | 'email-change';
export type VerificationChannel = 'email' | 'sms' | 'telegram';
export type VerificationMethod = 'code' | 'link';

@Service()
export class VerificationService extends BaseService {
    constructor(
        @inject(EmailService) private emailService: EmailService,
        @inject(AuthService) private authService: AuthService,
        @inject(TwoFactorAuth) private twoFactorAuth: TwoFactorAuth,
        @inject(AuthHelperService) private authHelperService: AuthHelperService
    ) {
        super();
    }

    /**
     * The one account a request names.
     * WHY: the two names used to be taken on trust, each for its own half of the work. A request with
     * a stranger's userId and one's own email got the link to the stranger's account by mail, and a request
     * with a userId alone was checked against the first code in the table, whoever it belonged to.
     */
    private async accountOf({ userId, email }: { userId?: unknown; email?: unknown }): Promise<any> {
        if (!userId && !email) throw new BadRequestError('Either userId or email is required');
        if (email && typeof email !== 'string') throw new BadRequestError('Invalid email');
        if (userId && !Number.isInteger(Number(userId))) throw new BadRequestError('Invalid userId');

        const user = await this.prisma.authUser.findUnique({
            where: email ? { email: email as string } : { id: Number(userId) }
        });
        if (!user) throw new NotFoundError('User not found');
        if (email && userId && user.id !== Number(userId)) throw new BadRequestError('The email and the user do not match');
        return user;
    }

    /**
     * A letter somebody without a session asks for: the caller learns nothing about the address.
     * WHY: anybody could go through addresses at /password/reset-request; "User not
     * found" against "sent" told which of them have an account. So nobody waits for this work (the time
     * would tell the same), and the reason stays in the log.
     * One reset letter in ten minutes for an account: the link of the first one still works.
     */
    sendToStranger(options: Parameters<VerificationService['generateVerification']>[0]): void {
        const work = async () => {
            const user = await this.accountOf(options);
            if (user.isDeleted) return this.logger.info('[VerificationService] No letter: the account is switched off', { userId: user.id });
            if (options.type === 'password-reset') {
                const last = await this.prisma.authPasswordReset.findFirst({ where: { userId: user.id } });
                const now = Date.now();
                if (last && last.expiresAt.getTime() > now && last.updatedAt.getTime() > now - 10 * 60 * 1000) {
                    return this.logger.info('[VerificationService] No letter: one was sent less than ten minutes ago', { userId: user.id });
                }
            }
            await this.generateVerification(options);
        };
        work().catch((e: any) => this.logger.warn('[VerificationService] No letter', { reason: e?.message }));
    }

    /**
     * Generate verification code or token
     */
    async generateVerification(options: {
        userId?: number;
        email?: string;
        type: VerificationType;
        channel: VerificationChannel;
        method: VerificationMethod;
        twoFactorMethod?: string;
    // code may be null on purpose: the EMAIL branch sends the code and deliberately does not
    // hand it back, which is the difference between emailing a code and answering with one.
    }): Promise<{token?: string, code?: string | null, message: string}> {
        this.logger.debug('[VerificationService] Generating verification', options);
        
        const { id: userId, email } = await this.accountOf(options);

        if (options.method === 'code') {
            return await this.generateVerificationCode({
                userId,
                email,
                type: options.type,
                channel: options.channel,
                twoFactorMethod: options.twoFactorMethod || TWO_FACTOR_METHODS.EMAIL
            });
        } else {
            return await this.generateVerificationLink({
                userId,
                email,
                type: options.type,
                channel: options.channel
            });
        }
    }

    /**
     * Handle auto-login after verification
     */
    async handleTempLogin(email: string, req: Request): Promise<any> {
        this.logger.debug('[VerificationService] Handling temp-login', { email });
        
        const user = await this.prisma.authUser.findUnique({
            where: { email }
        });

        if (user) {
            const tempPassword = crypto.randomBytes(8).toString('hex');
            const hashedPassword = await bcrypt.hash(tempPassword, 10);

            await this.prisma.authUser.update({
                where: { id: user.id },
                data: { password: hashedPassword }
            });

            await this.emailService.sendPasswordEmail(
                email,
                tempPassword,
                user.userName || email.split('@')[0]
            );

            return await this.authService.login(email, tempPassword, req);
        }
        
        return null;
    }

    /**
     * Generate verification code
     */
    private async generateVerificationCode(options: {
        userId: number;
        email: string;
        type: VerificationType;
        channel: VerificationChannel;
        twoFactorMethod?: string;
    // `code: string | null`: the EMAIL branch sends the code itself and deliberately does not
    // return it, which is the whole point of emailing it rather than answering with it.
    }): Promise<{code: string | null, message: string}> {
        this.logger.debug('[VerificationService] Generating verification code', { 
            userId: options.userId,
            type: options.type,
            channel: options.channel
        });
        
        if (options.type === '2fa') {
            const twoFactorMethod = options.twoFactorMethod || TWO_FACTOR_METHODS.EMAIL;
            this.logger.debug('[VerificationService] Generating 2FA code with method', {
                userId: options.userId,
                method: twoFactorMethod
            });

            // For EMAIL 2FA, use generateEmailCode() which actually sends the email
            if (twoFactorMethod.toLowerCase() === TWO_FACTOR_METHODS.EMAIL) {
                const result = await this.twoFactorAuth.generateEmailCode(options.userId);
                return {
                    code: null,
                    message: result.message || 'Verification code sent'
                };
            }

            // For other methods (APP), use setup2FA
            const result = await this.authService.setup2FA(options.userId, twoFactorMethod);
            return {
                code: null,
                message: 'Verification code sent'
            };
        }
        
        const code = crypto.randomInt(100000, 999999).toString();
        this.logger.debug('[VerificationService] Code generated', { userId: options.userId });
        
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes
        
        await this.prisma.authVerificationCode.upsert({
            where: { email: options.email },
            update: { 
                code, 
                expiresAt 
            },
            create: { 
                email: options.email, 
                code, 
                expiresAt 
            }
        });
        
        if (options.channel === 'email') {
            await this.emailService.sendVerificationCodeEmail(
                options.email, 
                code, 
                options.email.split('@')[0]
            );
        } else {
            this.logger.warn('[VerificationService] Channel not implemented', { channel: options.channel });
        }
        
        return { code, message: 'Verification code sent' };
    }

    /**
     * Generate verification link with token
     */
    private async generateVerificationLink(options: {
        userId: number;
        email: string;
        type: VerificationType;
        channel: VerificationChannel;
    }): Promise<{token: string, message: string}> {
        this.logger.debug('[VerificationService] Generating verification link', { 
            userId: options.userId,
            type: options.type,
            channel: options.channel
        });
        
        const verificationToken = crypto.randomBytes(32).toString('hex');
        const hashedToken = crypto.createHash('sha256').update(verificationToken).digest('hex');
        
        let expiresAt: Date;
        switch (options.type) {
            case 'registration':
            case 'email-change':
                expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
                break;
            case 'password-reset':
                expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
                break;
            default:
                expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        }
        
        switch (options.type) {
            case 'registration':
            case 'email-change':
                const existingVerification = await this.prisma.authEmailVerification.findFirst({
                    where: { userId: options.userId }
                });
                
                if (existingVerification) {
                    await this.prisma.authEmailVerification.update({
                        where: { id: existingVerification.id },
                        data: {
                            token: hashedToken,
                            expiresAt
                        }
                    });
                } else {
                    await this.prisma.authEmailVerification.create({
                        data: {
                            userId: options.userId,
                            token: hashedToken,
                            expiresAt
                        }
                    });
                }
                break;
                
            case 'password-reset':
                const existingReset = await this.prisma.authPasswordReset.findFirst({
                    where: { userId: options.userId }
                });
                
                if (existingReset) {
                    await this.prisma.authPasswordReset.update({
                        where: { id: existingReset.id },
                        data: {
                            token: hashedToken,
                            expiresAt
                        }
                    });
                } else {
                    await this.prisma.authPasswordReset.create({
                        data: {
                            userId: options.userId,
                            token: hashedToken,
                            expiresAt
                        }
                    });
                }
                break;
        }
        
        if (options.channel === 'email') {
            switch (options.type) {
                case 'registration':
                case 'email-change':
                    await this.emailService.sendVerificationEmail(
                        options.email, 
                        verificationToken, 
                        options.email.split('@')[0]
                    );
                    break;
                    
                case 'password-reset':
                    await this.emailService.sendPasswordResetEmail(
                        options.email, 
                        verificationToken, 
                        options.email.split('@')[0]
                    );
                    break;
            }
        } else {
            this.logger.warn('[VerificationService] Channel not implemented', { channel: options.channel });
        }
        
        return { token: verificationToken, message: 'Verification link sent' };
    }

    /**
     * Verify code
     */
    async verifyCode(options: {
        userId?: number;
        email?: string;
        code: string;
        type: VerificationType;
        tempToken?: string;
        twoFactorMethod?: string;
    }): Promise<{success: boolean, user?: any, token?: string}> {
        this.logger.debug('[VerificationService] Verifying code', { 
            userId: options.userId,
            email: options.email,
            type: options.type
        });
        
        if (options.type === '2fa') {
            if (!options.tempToken) {
                throw new BadRequestError('Temporary token is required for 2FA verification');
            }
            
            const twoFactorMethod = options.twoFactorMethod || TWO_FACTOR_METHODS.EMAIL;
            this.logger.debug('[VerificationService] Verifying 2FA with method', { 
                method: twoFactorMethod
            });
            
            const result = await this.authService.verify2FA(
                options.tempToken, 
                options.code,
                twoFactorMethod
            );
            
            return {
                success: true,
                user: result.userData,
                token: result.accessToken ?? undefined
            };
        }
        
        // One answer for no account, no code, a wrong one and an old one: this door is open to strangers
        const refused = () => new BadRequestError('Invalid or expired verification code');
        const user = await this.accountOf(options).catch(() => { throw refused(); });

        const verificationCode = await this.prisma.authVerificationCode.findUnique({
            where: { email: user.email }
        });
        
        if (!verificationCode) {
            throw refused();
        }
        
        if (verificationCode.code !== options.code) {
            throw refused();
        }
        
        if (verificationCode.expiresAt < new Date()) {
            throw refused();
        }
        
        switch (options.type) {
            case 'registration':
                await this.prisma.authUser.update({
                    where: { id: user.id },
                    data: { isEmailVerified: true }
                });
                break;
                
            case 'email-change':
                if (options.email && options.email !== user.email) {
                    await this.prisma.authUser.update({
                        where: { id: user.id },
                        data: { 
                            email: options.email,
                            isEmailVerified: true 
                        }
                    });
                }
                break;
        }
        
        await this.prisma.authVerificationCode.delete({
            where: { id: verificationCode.id }
        });
        
        // WHY: `user` is the raw prisma row - returning it published the bcrypt password hash to
        // anyone completing a verification code or link. Same whitelist as every other auth response.
        return { success: true, user: await this.authHelperService.sanitizeUser(user) };
    }

    /**
     * Verify token from link
     */
    async verifyToken(options: {
        token: string;
        type: VerificationType;
    }): Promise<{success: boolean, user?: any}> {
        this.logger.debug('[VerificationService] Verifying token', { type: options.type });
        
        if (!options.token) {
            throw new BadRequestError('Token is required');
        }
        
        const hashedToken = crypto.createHash('sha256').update(options.token).digest('hex');
        
        let verification;
        let user;
        
        switch (options.type) {
            case 'registration':
            case 'email-change':
                verification = await this.prisma.authEmailVerification.findFirst({
                    where: { token: hashedToken }
                });
                
                if (verification) {
                    user = await this.prisma.authUser.findUnique({
                        where: { id: verification.userId }
                    });
                }
                break;
                
            case 'password-reset':
                verification = await this.prisma.authPasswordReset.findFirst({
                    where: { token: hashedToken }
                });
                
                if (verification) {
                    user = await this.prisma.authUser.findUnique({
                        where: { id: verification.userId }
                    });
                }
                break;
                
            default:
                throw new BadRequestError(`Unsupported verification type: ${options.type}`);
        }
        
        if (!verification) {
            throw new BadRequestError('Invalid or expired token');
        }
        
        if (verification.expiresAt < new Date()) {
            throw new BadRequestError('Token has expired');
        }
        
        switch (options.type) {
            case 'registration':
            case 'email-change':
                await this.prisma.authUser.update({
                    // user is looked up and the branch above returns when it is missing; the compiler cannot
                    // see that across the switch, and inventing a second lookup to prove it would be worse.
                    where: { id: user!.id },
                    data: { isEmailVerified: true }
                });
                
                await this.prisma.authEmailVerification.delete({
                    where: { id: verification.id }
                });
                break;
                
            case 'password-reset':
                // Don't delete password reset token yet
                break;
        }
        
        // WHY: `user` is the raw prisma row - returning it published the bcrypt password hash to
        // anyone completing a verification code or link. Same whitelist as every other auth response.
        return { success: true, user: await this.authHelperService.sanitizeUser(user) };
    }

    /**
     * Reset password with token
     */
    async resetPassword(token: string, newPassword: string): Promise<{success: boolean, message: string}> {
        this.logger.debug('[VerificationService] Resetting password with token');
        
        if (!token || !newPassword) {
            throw new BadRequestError('Token and new password are required');
        }
        
        const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
        
        const passwordReset = await this.prisma.authPasswordReset.findFirst({
            where: { token: hashedToken }
        });
        
        if (!passwordReset) {
            throw new BadRequestError('Invalid or expired token');
        }
        
        if (passwordReset.expiresAt < new Date()) {
            throw new BadRequestError('Token has expired');
        }
        
        this.logger.debug('[VerificationService] Starting password hashing', { userId: passwordReset.userId });
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(newPassword, salt);
        
        this.logger.debug('[VerificationService] Updating user password in database', { userId: passwordReset.userId });
        await this.prisma.authUser.update({
            where: { id: passwordReset.userId },
            data: { 
                password: hashedPassword,
                isEmailVerified: true 
             }
        });
        
        this.logger.debug('[VerificationService] Deleting used password reset token', { 
            userId: passwordReset.userId,
            tokenId: passwordReset.id 
        });
        await this.prisma.authPasswordReset.delete({
            where: { id: passwordReset.id }
        });
        
        return { success: true, message: 'Password reset successfully' };
    }
}