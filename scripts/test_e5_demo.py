"""Offline tests using a tiny local release fixture."""
import hashlib
import io
from pathlib import Path
import runpy
import tarfile
import tempfile
import unittest


class InstallTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name).resolve()
        self.install = runpy.run_path(str(Path(__file__).with_name('e5-demo.py')))['install']
        base = root / 'artifacts'
        self.target = base / 'pretrained/model.safetensors'
        self.archive = root / 'demo.tar'
        data = b'fixture'
        with tarfile.open(self.archive, 'w') as bundle:
            item = tarfile.TarInfo('pretrained/model.safetensors')
            item.size = len(data)
            bundle.addfile(item, io.BytesIO(data))
        self.asset = dict(asset=self.archive.name,
                          sha256=hashlib.sha256(self.archive.read_bytes()).hexdigest(),
                          files={item.name: hashlib.sha256(data).hexdigest()})
        self.install.__globals__.update(BASE=base, URL=root.as_uri()+'/', ASSETS={'T0': self.asset})

    def test_install_and_reuse(self):
        with self.assertRaises(SystemExit):
            self.install('T0', True)
        self.install('T0', False)
        self.install('T0', True)
        self.assertEqual(self.target.read_bytes(), b'fixture')

    def test_existing_content_is_preserved(self):
        self.target.parent.mkdir(parents=True)
        self.target.write_bytes(b'other')
        with self.assertRaises(SystemExit):
            self.install('T0', False)
        self.assertEqual(self.target.read_bytes(), b'other')

    def test_invalid_archive_or_member(self):
        original = self.asset['sha256']
        self.asset['sha256'] = '0'*64
        with self.assertRaises(SystemExit):
            self.install('T0', False)
        self.asset['sha256'] = original
        self.asset['files']['pretrained/model.safetensors'] = '0'*64
        with self.assertRaises(SystemExit):
            self.install('T0', False)
        self.assertFalse(self.target.exists())

    def test_path_escape(self):
        self.asset['files'] = {'../outside': '0'*64}
        with self.assertRaises(SystemExit):
            self.install('T0', False)


if __name__ == '__main__':
    unittest.main()
