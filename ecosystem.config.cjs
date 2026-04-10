module.exports = {
  apps: [
    {
      name: 'lynx_core_api_main',
      namespace: 'api', // Change this namespace according to your project type
      script: './build/src/server.js',
      exec_mode: 'fork',
      node_args: '--max-old-space-size=1024',
      max_memory_restart: '850M',
      out_file: './logs/out.log',
      error_file: './logs/error.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      env: {
        NODE_ENV: 'development',
      },
      env_production: {
        NODE_ENV: 'production',
      },
    },
  ],
};