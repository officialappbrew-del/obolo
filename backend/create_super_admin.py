import argparse
import getpass

if __package__:
    from . import main
else:
    import main


def main_cli():
    parser = argparse.ArgumentParser(description="Create or reset the one Obolo Translator super admin.")
    parser.add_argument("username", nargs="?", help="Super admin username")
    args = parser.parse_args()

    username = (args.username or input("Super admin username: ").strip()).strip()
    if len(username) < 3:
        raise SystemExit("Username must be at least 3 characters.")

    password = getpass.getpass("Super admin password: ")
    password_confirmation = getpass.getpass("Confirm password: ")
    if password != password_confirmation:
        raise SystemExit("Passwords do not match.")
    if len(password) < 8:
        raise SystemExit("Password must be at least 8 characters.")

    db = main.SessionLocal()
    try:
        super_admins = db.query(main.User).filter(main.User.is_super_admin == 1).all()
        if super_admins:
            existing = next(
                (user for user in super_admins if user.username.lower() == username.lower()),
                None,
            )
            if len(super_admins) == 1 and existing:
                existing.hashed_password = main.pwd_context.hash(password)
                existing.is_admin = 1
                db.commit()
                print(f"Updated existing super admin: {existing.username}")
                return
            raise SystemExit("A super admin already exists. Use the super-admin dashboard to create admin accounts.")

        user = db.query(main.User).filter(main.User.username == username).first()
        if user:
            user.hashed_password = main.pwd_context.hash(password)
            user.is_admin = 1
            user.is_super_admin = 1
        else:
            user = main.User(
                username=username,
                hashed_password=main.pwd_context.hash(password),
                is_admin=1,
                is_super_admin=1,
            )
            db.add(user)
        db.commit()
        print(f"Created super admin: {username}")
    finally:
        db.close()


if __name__ == "__main__":
    main_cli()
