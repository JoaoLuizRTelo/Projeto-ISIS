from app import create_app, get_env_name

app = create_app(get_env_name())


if __name__ == "__main__":
    env = get_env_name()
    app.logger.info("Iniciando API Flask no modo %s", env)
    app.run(host="127.0.0.1", port=5000, debug=app.config.get("DEBUG", False))
