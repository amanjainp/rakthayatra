import { PrismaClient, UserStatus, BloodGroup, User, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { generateAccessToken, generateSecureToken, generateOTP } from '../utils/crypto';
import { cacheService } from './cache.service';
import { metricsService } from './metrics.service';
import logger from '../config/logger';

const prisma = new PrismaClient();

export class AuthService {
  async register(
    email: string,
    passwordRaw: string,
    roleName: string,
    details: any,
    ipAddress?: string,
  ): Promise<{ user: User; otp: string }> {
    const normalizedEmail = email.trim().toLowerCase();

    // 1. Find role
    const role = await prisma.role.findUnique({
      where: { name: roleName.toUpperCase() },
    });
    if (roleName.toUpperCase() === 'PATIENT' || roleName.toUpperCase() === 'RECIPIENT') {
      throw new Error('Registration for the Recipient/Patient role is no longer permitted.');
    }

    if (!role) {
      throw new Error(`Role ${roleName} does not exist in the system.`);
    }

    // 2. Check if email is already taken
    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });
    if (existingUser) {
      throw new Error('This email address is already registered. Please sign in instead.');
    }

    // 2b. Pre-validate role-specific unique fields and DOB to return clear errors quickly
    let parsedDob: Date | null = null;
    if (role.name === 'DONOR') {
      if (!details.fullName || !details.phone || !details.bloodGroup) {
        throw new Error('Missing required donor profile fields (Full Name, Phone, and Blood Group).');
      }
      parsedDob = details.dob ? new Date(details.dob) : null;
      if (!parsedDob || isNaN(parsedDob.getTime())) {
        throw new Error('Please provide a valid Date of Birth.');
      }
      const existingPhone = await prisma.donorProfile.findUnique({
        where: { phone: String(details.phone).trim() },
      });
      if (existingPhone) {
        throw new Error('This phone number is already registered to another donor account.');
      }
    } else if (role.name === 'HOSPITAL') {
      if (!details.name || !details.licenseNumber || !details.phone) {
        throw new Error('Missing required hospital profile fields (Facility Name, License Number, and Phone).');
      }
      const existingLicense = await prisma.hospitalProfile.findUnique({
        where: { licenseNumber: String(details.licenseNumber).trim() },
      });
      if (existingLicense) {
        throw new Error('This hospital license number is already registered.');
      }
    } else if (role.name === 'BLOOD_BANK') {
      if (!details.name || !details.licenseNumber || !details.phone) {
        throw new Error('Missing required blood bank profile fields (Facility Name, License Number, and Phone).');
      }
      const existingLicense = await prisma.bloodBankProfile.findUnique({
        where: { licenseNumber: String(details.licenseNumber).trim() },
      });
      if (existingLicense) {
        throw new Error('This blood bank license number is already registered.');
      }
    }

    // 3. Hash password
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(passwordRaw, salt);
    const otp = generateOTP();

    // 4. Create user and profile in transaction
    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: normalizedEmail,
          passwordHash,
          roleId: role.id,
          status: UserStatus.ACTIVE,
        },
      });

      if (role.name === 'DONOR') {
        await tx.donorProfile.create({
          data: {
            userId: user.id,
            fullName: String(details.fullName).trim(),
            gender: details.gender || 'Not Specified',
            dob: parsedDob!,
            phone: String(details.phone).trim(),
            bloodGroup: details.bloodGroup as BloodGroup,
            address: details.address || 'Unknown',
            latitude: parseFloat(details.latitude) || 0.0,
            longitude: parseFloat(details.longitude) || 0.0,
            consentGiven: details.consentGiven === true,
            consentDate: details.consentGiven === true ? new Date() : null,
            isCardPublic: details.isCardPublic !== false,
            emergencyContactName: details.emergencyContactName ? String(details.emergencyContactName).trim() : null,
            emergencyContactRelation: details.emergencyContactRelation ? String(details.emergencyContactRelation).trim() : null,
            emergencyContactPhone: details.emergencyContactPhone ? String(details.emergencyContactPhone).trim() : null,
          },
        });
      } else if (role.name === 'HOSPITAL') {
        await tx.hospitalProfile.create({
          data: {
            userId: user.id,
            name: String(details.name).trim(),
            licenseNumber: String(details.licenseNumber).trim(),
            phone: String(details.phone).trim(),
            address: details.address || 'Unknown',
            city: details.city || 'Unknown',
            latitude: parseFloat(details.latitude) || 0.0,
            longitude: parseFloat(details.longitude) || 0.0,
          },
        });
      } else if (role.name === 'BLOOD_BANK') {
        await tx.bloodBankProfile.create({
          data: {
            userId: user.id,
            name: String(details.name).trim(),
            licenseNumber: String(details.licenseNumber).trim(),
            phone: String(details.phone).trim(),
            address: details.address || 'Unknown',
            city: details.city || 'Unknown',
            latitude: parseFloat(details.latitude) || 0.0,
            longitude: parseFloat(details.longitude) || 0.0,
          },
        });
      }

      // Create explicit user consent log
      await tx.userConsent.create({
        data: {
          userId: user.id,
          consentGiven: details.consentGiven === true || details.consentGiven === 'true',
          consentVersion: details.consentVersion || '1.0.0',
          privacyPolicyVersion: details.privacyPolicyVersion || '1.0.0',
          termsVersion: details.termsVersion || '1.0.0',
          ipAddress: ipAddress || null,
        },
      });

      // Create Audit Log
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: 'USER_REGISTER',
          details: { role: role.name, email: user.email },
          ipAddress: ipAddress || null,
        },
      });

      return { user, otp };
    });

    // Store OTP in cache outside DB transaction (non-blocking if cache is slow)
    cacheService.set(`otp:${normalizedEmail}`, otp, 300).catch((err) => {
      logger.warn(`Failed to cache registration OTP: ${err?.message}`);
    });

    logger.info(`[AUDIT] Action: USER_REGISTER | User: ${result.user.id} | Role: ${role.name}`);

    return result;
  }

  async login(
    email: string,
    passwordRaw: string,
    ipAddress?: string,
  ): Promise<{ accessToken: string; refreshToken: string; user: User & { role: Role; donorProfile?: any; hospitalProfile?: any; bloodBankProfile?: any } }> {
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const user = await prisma.user.findUnique({
        where: { email: normalizedEmail },
        include: {
          role: true,
          donorProfile: true,
          hospitalProfile: true,
          bloodBankProfile: true,
        },
      });

      if (!user || user.deletedAt) {
        throw new Error('Invalid email or password.');
      }

      if (user.status === UserStatus.SUSPENDED) {
        throw new Error('Your account has been suspended. Please contact support.');
      }

      const isMatch = await bcrypt.compare(passwordRaw, user.passwordHash);
      if (!isMatch) {
        throw new Error('Invalid email or password.');
      }

      const accessToken = generateAccessToken({ userId: user.id, role: user.role.name });
      const refreshTokenString = generateSecureToken();
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

      await prisma.$transaction(async (tx) => {
        await tx.refreshToken.create({
          data: {
            token: refreshTokenString,
            userId: user.id,
            expiresAt,
          },
        });

        await tx.auditLog.create({
          data: {
            userId: user.id,
            action: 'USER_LOGIN',
            details: { email: user.email },
            ipAddress: ipAddress || null,
          },
        });
      });

      metricsService.recordLoginSuccess();
      logger.info(`[AUDIT] Action: USER_LOGIN | User: ${user.id} | Email: ${user.email}`);
      return { accessToken, refreshToken: refreshTokenString, user };
    } catch (error) {
      metricsService.recordLoginFailure();
      throw error;
    }
  }

  async logout(tokenString: string, ipAddress?: string): Promise<void> {
    const record = await prisma.refreshToken.findUnique({
      where: { token: tokenString },
    });

    if (record) {
      await prisma.$transaction(async (tx) => {
        await tx.refreshToken.delete({
          where: { id: record.id },
        });

        await tx.auditLog.create({
          data: {
            userId: record.userId,
            action: 'USER_LOGOUT',
            details: { message: 'User logged out' },
            ipAddress: ipAddress || null,
          },
        });
      });

      logger.info(`[AUDIT] Action: USER_LOGOUT | User: ${record.userId}`);
    }
  }

  async refresh(
    tokenString: string,
    ipAddress?: string,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    try {
      const record = await prisma.refreshToken.findUnique({
        where: { token: tokenString },
        include: { user: { include: { role: true } } },
      });

      if (!record || record.expiresAt < new Date()) {
        if (record) {
          await prisma.refreshToken.delete({ where: { id: record.id } });
        }
        throw new Error('Refresh token is invalid or has expired.');
      }

      if (record.user.deletedAt !== null && record.user.deletedAt !== undefined) {
        await prisma.refreshToken.delete({ where: { id: record.id } });
        throw new Error('User account has been deleted.');
      }

      if (record.user.status !== undefined && record.user.status !== null && record.user.status !== 'ACTIVE') {
        await prisma.refreshToken.delete({ where: { id: record.id } });
        throw new Error('User account is suspended or pending verification.');
      }

      // Refresh Token Rotation (RTR): delete old one and assign a new one
      const newAccessToken = generateAccessToken({ userId: record.userId, role: record.user.role.name });
      const newRefreshTokenString = generateSecureToken();
      const newExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      await prisma.$transaction(async (tx) => {
        await tx.refreshToken.delete({
          where: { id: record.id },
        });

        await tx.refreshToken.create({
          data: {
            token: newRefreshTokenString,
            userId: record.userId,
            expiresAt: newExpiresAt,
          },
        });

        await tx.auditLog.create({
          data: {
            userId: record.userId,
            action: 'TOKEN_REFRESH',
            details: { message: 'Token rotated' },
            ipAddress: ipAddress || null,
          },
        });
      });

      metricsService.recordJWTRefresh(true);
      return { accessToken: newAccessToken, refreshToken: newRefreshTokenString };
    } catch (error) {
      metricsService.recordJWTRefresh(false);
      throw error;
    }
  }

  async verifyOtp(email: string, otp: string, ipAddress?: string): Promise<void> {
    try {
      const attemptsKey = `otp-attempts:${email}`;
      const attemptsStr = await cacheService.get(attemptsKey);
      let attempts = 0;
      if (attemptsStr && attemptsStr.length !== 6) {
        attempts = parseInt(attemptsStr, 10) || 0;
      }
      
      if (attempts >= 5) {
        metricsService.recordOTPLockout();
        throw new Error('Too many invalid OTP attempts. Please request a new OTP.');
      }

      const cachedOtp = await cacheService.get(`otp:${email}`);
      if (!cachedOtp || cachedOtp !== otp) {
        await cacheService.set(attemptsKey, (attempts + 1).toString(), 300);
        throw new Error('Invalid or expired OTP.');
      }

      await cacheService.delete(attemptsKey);
      await cacheService.delete(`otp:${email}`);

      const user = await prisma.user.findUnique({
        where: { email },
      });

      if (user) {
        // Set status to active if pending email verification (e.g. for donors or patients)
        if (user.status === UserStatus.PENDING_VERIFICATION) {
          // If hospital or blood bank, verification still requires admin document review,
          // but we flag their email validation in logs
          // For simplicity:
          await prisma.user.update({
            where: { id: user.id },
            data: { status: UserStatus.ACTIVE },
          });

          await prisma.auditLog.create({
            data: {
              userId: user.id,
              action: 'EMAIL_VERIFIED',
              details: { email },
              ipAddress: ipAddress || null,
            },
          });

          logger.info(`[AUDIT] Action: EMAIL_VERIFIED | User: ${user.id}`);
        }
      }
      metricsService.recordOTPVerification(true);
    } catch (error) {
      metricsService.recordOTPVerification(false);
      throw error;
    }
  }

  async resendOtp(email: string): Promise<string> {
    const user = await prisma.user.findUnique({
      where: { email },
    });
    if (!user) {
      throw new Error('User not found.');
    }

    const otp = generateOTP();
    await cacheService.set(`otp:${email}`, otp, 300);
    return otp;
  }

  async forgotPassword(email: string): Promise<string> {
    const user = await prisma.user.findUnique({
      where: { email },
    });
    if (!user) {
      throw new Error('User not found.');
    }

    const resetToken = generateSecureToken();
    await cacheService.set(`reset:${resetToken}`, user.id, 1800); // 30 mins TTL
    return resetToken;
  }

  async resetPassword(resetToken: string, passwordRaw: string, ipAddress?: string): Promise<void> {
    const userId = await cacheService.get(`reset:${resetToken}`);
    if (!userId) {
      throw new Error('Invalid or expired password reset token.');
    }

    await cacheService.delete(`reset:${resetToken}`);

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(passwordRaw, salt);

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'PASSWORD_RESET',
          details: { message: 'Password reset completed' },
          ipAddress: ipAddress || null,
        },
      });
    });

    logger.info(`[AUDIT] Action: PASSWORD_RESET | User: ${userId}`);
  }
}
export const authService = new AuthService();
