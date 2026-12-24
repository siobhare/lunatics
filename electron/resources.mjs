// Ставит программе значок и сведения о версии. node electron/resources.mjs <файл.exe> <значок.ico>
import { readFileSync, writeFileSync } from 'node:fs';
import * as ResEdit from 'resedit';

const [file, icon] = process.argv.slice(2);
const [major, minor, patch] = process.env.VERSION.split('.').map(Number);
const exe = ResEdit.NtExecutable.from(readFileSync(file));
const res = ResEdit.NtExecutableResource.from(exe);

const [group] = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
const images = ResEdit.Data.IconFile.from(readFileSync(icon)).icons.map((i) => i.data);
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, group.id, group.lang, images);

const [info] = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
info.setFileVersion(major, minor, patch, 0);
info.setProductVersion(major, minor, patch, 0);
for (const lang of info.getAllLanguagesForStringValues())
  info.setStringValues(lang, {
    ProductName: 'Лунатики 3D: Земляне',
    FileDescription: 'Лунатики 3D: Земляне',
    CompanyName: 'siobhare',
    InternalName: 'Lunatics3D',
    OriginalFilename: 'Лунатики 3D.exe',
    LegalCopyright: '© 2026 siobhare',
  });
info.outputToResourceEntries(res.entries);
res.outputResource(exe);
writeFileSync(file, Buffer.from(exe.generate()));
