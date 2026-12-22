/** @type {import('next').NextConfig} */
export default {
  serverExternalPackages: ['pg', '@electric-sql/pglite'],
  rewrites: async () => [
    { source: '/v1/audio/speech', destination: '/api/v1/audio/speech' },
    { source: '/v1/profiles', destination: '/api/v1/profiles' },
  ],
};
