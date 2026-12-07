import NextAuth, { CredentialsSignin } from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { authenticateCredentials, findAccount, publicAccount } from './server/next/accounts.js';

class RateLimited extends CredentialsSignin {
  code = 'rate_limited';
}

export const { handlers, auth } = NextAuth({
  trustHost: true,
  pages: { signIn: '/' },
  session: { strategy: 'jwt', maxAge: 30 * 24 * 60 * 60 },
  providers: [
    Credentials({
      credentials: { email: {}, password: {}, remember: {} },
      async authorize(input, request) {
        try {
          return await authenticateCredentials(input, request);
        } catch (error) {
          if (error.status === 429) throw new RateLimited();
          throw error;
        }
      }
    })
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
        token.version = user.authVersion;
        token.deadline = Date.now() + (user.remember ? 30 * 24 : 12) * 60 * 60 * 1000;
      }
      if (!token.sub || !token.deadline || Date.now() >= token.deadline) return null;
      const account = await findAccount(token.sub);
      if (!account?.active || account.auth_version !== token.version) return null;
      token.account = publicAccount(account);
      return token;
    },
    session({ session, token }) {
      return { ...session, user: token.account };
    }
  }
});
