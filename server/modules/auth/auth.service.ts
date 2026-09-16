// server/modules/auth/auth.service.ts — JWT + password hashing with node:crypto
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../../config';
import { userRepository, refreshTokenRepository } from '../../database/repositories/user.repository';
import { generateId } from '../../utils/helpers';
import { UnauthorizedError, ValidationError, ConflictError } from '../../utils/errors';
import { createLogger } from '../../utils/logger';

const log = createLogger('AuthService');

export interface TokenPayload {
  userId: string;
  email: string;
  role: string;
  name: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  user: { id: string; name: string; email: string; phone: string; role: string; avatarUrl: string | null };
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  const hashBuffer = Buffer.from(hash, 'hex');
  const derivedBuffer = scryptSync(password, salt, 64);
  return timingSafeEqual(hashBuffer, derivedBuffer);
}

function generateAccessToken(payload: TokenPayload): string {
  return jwt.sign(payload, config.JWT_SECRET, { expiresIn: config.JWT_ACCESS_EXPIRY } as jwt.SignOptions);
}

function generateRefreshToken(userId: string): string {
  const token = randomBytes(40).toString('hex');
  const expiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  refreshTokenRepository.create(generateId('rt'), userId, token, expiry);
  return token;
}

export const authService = {
  register(data: { name: string; email: string; phone: string; password: string; role?: string }): AuthTokens {
    // Validate
    if (!data.name || !data.email || !data.phone || !data.password) {
      throw new ValidationError('Name, email, phone, and password are required');
    }
    if (data.password.length < 6) {
      throw new ValidationError('Password must be at least 6 characters');
    }

    // Check duplicate email
    const existing = userRepository.findByEmail(data.email);
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const userId = generateId('user');
    const passwordHash = hashPassword(data.password);
    const role = data.role || 'customer';

    const user = userRepository.create({
      id: userId,
      name: data.name,
      email: data.email,
      phone: data.phone,
      passwordHash,
      role,
      pumpId: null,
      avatarUrl: null,
    });

    const payload: TokenPayload = { userId: user.id, email: user.email!, role: user.role, name: user.name };
    const accessToken = generateAccessToken(payload);
    const refreshToken = generateRefreshToken(user.id);

    log.info('User registered', { userId: user.id, role: user.role });
    return {
      accessToken,
      refreshToken,
      user: { id: user.id, name: user.name, email: user.email!, phone: user.phone, role: user.role, avatarUrl: user.avatarUrl },
    };
  },

  login(data: { email: string; password: string }): AuthTokens {
    if (!data.email || !data.password) {
      throw new ValidationError('Email and password are required');
    }

    const user = userRepository.findByEmail(data.email);
    if (!user || !verifyPassword(data.password, user.passwordHash)) {
      throw new UnauthorizedError('Invalid email or password');
    }

    if (!user.isActive) {
      throw new UnauthorizedError('Account is deactivated');
    }

    userRepository.updateLastLogin(user.id);

    const payload: TokenPayload = { userId: user.id, email: user.email!, role: user.role, name: user.name };
    const accessToken = generateAccessToken(payload);

    // Clean old refresh tokens and issue new one
    refreshTokenRepository.deleteByUserId(user.id);
    const refreshToken = generateRefreshToken(user.id);

    log.info('User logged in', { userId: user.id, role: user.role });
    return {
      accessToken,
      refreshToken,
      user: { id: user.id, name: user.name, email: user.email!, phone: user.phone, role: user.role, avatarUrl: user.avatarUrl },
    };
  },

  refresh(token: string): { accessToken: string; refreshToken: string } {
    const stored = refreshTokenRepository.findByToken(token);
    if (!stored) {
      throw new UnauthorizedError('Invalid refresh token');
    }

    if (new Date(stored.expiresAt) < new Date()) {
      refreshTokenRepository.deleteByToken(token);
      throw new UnauthorizedError('Refresh token expired');
    }

    const user = userRepository.findById(stored.userId);
    if (!user) {
      throw new UnauthorizedError('User not found');
    }

    // Rotate: delete old, issue new
    refreshTokenRepository.deleteByToken(token);
    const payload: TokenPayload = { userId: user.id, email: user.email!, role: user.role, name: user.name };
    const accessToken = generateAccessToken(payload);
    const newRefreshToken = generateRefreshToken(user.id);

    return { accessToken, refreshToken: newRefreshToken };
  },

  verifyAccessToken(token: string): TokenPayload {
    try {
      return jwt.verify(token, config.JWT_SECRET) as TokenPayload;
    } catch {
      throw new UnauthorizedError('Invalid or expired access token');
    }
  },

  getProfile(userId: string) {
    const user = userRepository.findById(userId);
    if (!user) throw new UnauthorizedError('User not found');
    return { id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role, avatarUrl: user.avatarUrl, createdAt: user.createdAt };
  },
};
