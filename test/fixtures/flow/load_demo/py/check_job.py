import importlib.util
import subprocess


def main():
    spec = importlib.util.spec_from_file_location("job", "py/job.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    subprocess.run(["python3", "py/nightly.py"])


if __name__ == "__main__":
    main()
