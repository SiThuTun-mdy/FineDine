/**
 * @jest-environment jsdom
 */
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { renderWithIntl } from '../helpers/renderWithIntl'
import EditCategoryForm from '../../apps/web/app/(restaurant-owner)/owner/EditCategoryForm'
import EditMenuItemForm from '../../apps/web/app/(restaurant-owner)/owner/EditMenuItemForm'

const categoryId = '00000000-0000-4000-8000-000000000010'
const categories = [{ id: categoryId, name: 'Mains' }] as never[]
const item = { id: 'm1', name: 'Soup', description: '', price: 5, category_id: categoryId } as never

const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }))

describe('menu edit forms', () => {
    afterEach(cleanup)

    it('saves the edited item', async () => {
        const onSave = jest.fn().mockResolvedValue(null)
        renderWithIntl(<EditMenuItemForm item={item} categories={categories} onSave={onSave} onCancel={jest.fn()} />)

        type('Price', '6.5')
        type('Description', 'Tomato')
        save()

        expect(onSave).toHaveBeenCalledWith({
            name: 'Soup',
            description: 'Tomato',
            price: 6.5,
            category_id: categoryId,
        })
    })

    it('does not save an item without a price', async () => {
        const onSave = jest.fn()
        renderWithIntl(<EditMenuItemForm item={item} categories={categories} onSave={onSave} onCancel={jest.fn()} />)

        type('Price', '')
        save()

        expect((await screen.findByRole('alert')).textContent).toBe('Price must be positive')
        expect(onSave).not.toHaveBeenCalled()
    })

    it('refuses a duplicate category name and shows a server error', async () => {
        const onSave = jest.fn().mockResolvedValue('Category not found')
        renderWithIntl(<EditCategoryForm initialName="Mains" otherNames={['Drinks']} onSave={onSave} onCancel={jest.fn()} />)

        type('Category name', 'drinks')
        save()
        expect((await screen.findByRole('alert')).textContent).toBe('A category with this name already exists')

        type('Category name', 'Main Course')
        save()
        expect(await screen.findByText('Category not found')).toBeTruthy()
    })
})
