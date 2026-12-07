const nextConfig = {
  distDir: '.next-h2s',
  poweredByHeader: false,
  outputFileTracingExcludes: {
    '/*': ['./var/**/*', './data/**/*', './backups/**/*', './legacy/**/*', './scripts/**/*', './.env*', './HARD2SOFT_INVENTORY*.xlsx']
  },
  serverExternalPackages: ['@electric-sql/pglite', 'postgres', 'xlsx', 'yauzl'],
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'no-referrer' }
      ]
    }];
  }
};

export default nextConfig;
