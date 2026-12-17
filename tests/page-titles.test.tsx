import { render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { pageNameOf, tabTitle, usePageTitle } from '../src/pageTitles';

/* Every panel page names the browser tab after itself: "<page> — <application title>". */
describe('the browser tab title of a panel page', () => {
  it('names each page by its address, in the words of the sidebar and the page', () => {
    expect(pageNameOf('/manage')).toBe('Applicants');
    expect(pageNameOf('/manage/')).toBe('Applicants');
    expect(pageNameOf('/manage/overview')).toBe('Overview');
    expect(pageNameOf('/manage/dashboard')).toBe('Dashboard');
    expect(pageNameOf('/manage/applicants/8822e228')).toBe('Applicant details');
    expect(pageNameOf('/manage/applicants/8822e228/edit')).toBe('Edit form');
    expect(pageNameOf('/manage/students/new')).toBe('New student');
    expect(pageNameOf('/manage/students/8822e228/fill')).toBe('Fill the form');
    expect(pageNameOf('/manage/batches')).toBe('Batches');
    expect(pageNameOf('/manage/batches/removals')).toBe('Removed students and dissolved batches');
    expect(pageNameOf('/manage/batches/f4e94926')).toBe('Batch details');
    expect(pageNameOf('/manage/masters/lists')).toBe('Dropdown lists');
    expect(pageNameOf('/manage/masters/lists/religion')).toBe('Dropdown lists');
    expect(pageNameOf('/manage/masters/technologies')).toBe('Technologies');
    expect(pageNameOf('/manage/masters/fields')).toBe('Form fields');
    expect(pageNameOf('/manage/centres')).toBe('Center Master');
    expect(pageNameOf('/manage/centres/new')).toBe('New centre');
    expect(pageNameOf('/manage/centres/c1')).toBe('Centre details');
    expect(pageNameOf('/manage/centres/c1/edit')).toBe('Edit centre');
    expect(pageNameOf('/manage/users')).toBe('Users');
    expect(pageNameOf('/manage/users/new')).toBe('New user');
    expect(pageNameOf('/manage/users/u1/edit')).toBe('Edit user');
    expect(pageNameOf('/manage/roles')).toBe('Roles');
    expect(pageNameOf('/manage/integrations')).toBe('External Integration');
    expect(pageNameOf('/manage/settings')).toBe('Settings');
    expect(pageNameOf('/manage/login')).toBe('Staff login');
  });

  it('adds the CMS tab, the first one without a tab', () => {
    expect(pageNameOf('/manage/cms/apply')).toBe('CMS: Apply link');
    expect(pageNameOf('/manage/cms/header')).toBe('CMS: Header & menu');
    expect(pageNameOf('/manage/cms')).toBe('CMS: Site & links');
    expect(pageNameOf('/manage/cms/unknown')).toBe('CMS: Site & links');
  });

  it('is the application title alone for an address it does not know', () => {
    expect(pageNameOf('/somewhere')).toBe('');
    expect(tabTitle('', 'IPP')).toBe('IPP');
    expect(tabTitle('Batches', 'IPP')).toBe('Batches — IPP');
  });

  it('is set on the page as "<page> — <application title>"', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    function Page() {
      usePageTitle();
      return null;
    }
    render(
      <MemoryRouter initialEntries={['/manage/settings']}>
        <Page />
      </MemoryRouter>,
    );
    await waitFor(() => expect(document.title).toBe('Settings — 3 MONTH INTERNSHIP PLACEMENT PROGRAM'));
    vi.unstubAllGlobals();
  });
});
